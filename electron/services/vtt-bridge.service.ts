/**
 * The door for virtual tabletops. It listens only on 127.0.0.1, but any page open in the browser
 * of this computer can reach it, so:
 * - Host must be this address: a site cannot point its own domain here (DNS rebinding);
 * - Origin may be absent (a script) or any well-formed http or https origin, because Foundry VTT runs on
 *   localhost, on an address of the network or on a host such as The Forge, and Roll20 on its own site. It
 *   says nothing about trust: files, extensions and `null` are refused, and the token is who authenticates;
 * - CORS answers only the origin that asked, and never with credentials;
 * - the token never goes in a URL, which ends up in logs: it is a header, or the first message of the WebSocket.
 */
import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import type { VttBridgeStatus, VttIncomingEvent, VttLobby, VttStateSnapshot } from '../../src/shared/types/vtt.types.js'
import type { WhisperLoss } from '../../src/shared/types/whisper.types.js'
import { createAttemptLimiter, createRateLimiter, isSameSecret } from './network-guards.js'
import { MAX_ONLINE_FILE_BYTES, createVttWhispers } from './vtt-whispers.js'
import type { VttWhispers } from './vtt-whispers.js'
import { CloseCode, acceptWebSocket, refuseUpgrade } from './websocket.js'
import type { WebSocketConnection } from './websocket.js'
import type { FileCue, WhisperSound } from './whisper-sound.js'

export interface VttBridgeOptions {
  /** Checks what came from the network, and throws when it is not an event. */
  parseEvent: (value: unknown) => VttIncomingEvent
  onEvent: (event: VttIncomingEvent) => void
  onStatus: (status: VttBridgeStatus) => void
  /** Null when the sound may not be whispered. */
  findSound?: (cue: FileCue) => WhisperSound | null
  /** Who can be whispered to by the tabletop changed, or what they hear. */
  onWhispers?: () => void
  onWhisperLost?: (loss: WhisperLoss) => void
  /** Of the module that this app writes: an older one in the tabletop is told to the Keeper. */
  moduleVersion?: () => string | undefined
  /** Told to the tabletop, for its diagnosis. */
  appVersion?: () => string
  /** Only the tests change it. */
  now?: () => number
}

/** The door for virtual tabletops, only on this computer. It opens when `start` is called, and never by itself. */
export interface VttBridge {
  status: () => VttBridgeStatus
  /** Closes the one that was open. Resolves when the port is open or refused, and never rejects. */
  start: (port: number, token: string) => Promise<VttBridgeStatus>
  stop: () => Promise<VttBridgeStatus>
  /** Null refuses the events, except the one that opens an investigation: there is no session on the screen. */
  publish: (snapshot: VttStateSnapshot | null) => void
  /** What can be opened. Until the first one, nothing can. */
  publishLobby: (lobby: VttLobby) => void
  whispers: Pick<VttWhispers<object>, 'listeners' | 'send' | 'stop'>
}

const HOST = '127.0.0.1'
const API_VERSION = 1
const MAX_MESSAGE_BYTES = 16 * 1024
const AUTH_TIMEOUT_MS = 3000
const MAX_FAILURES = 5
const FAILURE_WINDOW_MS = 60_000
const EVENTS_PER_SECOND = 30
const MAX_CONNECTIONS = 16
/** Of one origin, still without the token: a site that opens many leaves room for the tabletop. */
const MAX_UNKNOWN_PER_ORIGIN = 3
const MAX_NAME_LENGTH = 60
const STOP_GRACE_MS = 200
const WHISPER_PATH = '/api/v1/whisper/'

const NOBODY = { failure: null, clients: [], hasOutdatedModule: false }

type ErrorName =
  | 'unauthorized' | 'too_many_attempts' | 'rate_limited' | 'invalid_json' | 'invalid_event' | 'no_session' | 'unknown_investigation'

interface Client {
  connection: WebSocketConnection
  origin: string | undefined
  /** Null until the token is accepted. */
  name: string | null
  isOutdated: boolean
}

interface Door {
  server: Server
  token: string
  clients: Set<Client>
}

/** Absent, or written exactly as a browser writes the origin of a site. */
export function isAllowedOrigin(origin: string | undefined): boolean {
  if (origin === undefined) return true
  if (!URL.canParse(origin)) return false
  const url = new URL(origin)
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === origin
}

/** What the tabletop calls itself, for the screen. */
function asClientName(value: unknown): string {
  const name = typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, MAX_NAME_LENGTH) : ''
  return name || 'VTT'
}

const VERSION = /^\d{1,5}(\.\d{1,5}){0,3}$/

export function isOlderVersion(version: string, than: string): boolean {
  const [a, b] = [version, than].map((text) => text.split('.').map(Number))
  const index = b.findIndex((part, i) => part !== (a[i] ?? 0))
  return index !== -1 && (a[index] ?? 0) < b[index]
}

/** The modules before 1.2.0 did not tell their version, and a script that is not the module has none to tell. */
function isOutdatedModule({ client, moduleVersion }: Record<string, unknown>, current: string | undefined): boolean {
  if (current === undefined) return false
  if (typeof moduleVersion === 'string' && VERSION.test(moduleVersion)) return isOlderVersion(moduleVersion, current)
  return typeof client === 'string' && client.startsWith('Foundry VTT')
}

/** Null when it is bigger than the limit. */
async function readBody(request: IncomingMessage): Promise<string | null> {
  if (Number(request.headers['content-length'] ?? 0) > MAX_MESSAGE_BYTES) return null
  const chunks: Buffer[] = []
  let size = 0
  // Giving up must not cut the connection before the answer
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size > MAX_MESSAGE_BYTES) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Null when there is none, or when it changed since it was offered. */
async function readSound(sound: WhisperSound | null): Promise<Buffer | null> {
  try {
    return sound && (await stat(sound.filePath)).size <= MAX_ONLINE_FILE_BYTES ? await readFile(sound.filePath) : null
  } catch {
    return null
  }
}

export function createVttBridge({
  parseEvent, onEvent, onStatus, findSound = () => null, onWhispers = () => {}, onWhisperLost = () => {}, moduleVersion = () => undefined,
  appVersion = () => '', now
}: VttBridgeOptions): VttBridge {
  let status: VttBridgeStatus = { state: 'off', port: 0, ...NOBODY }
  let door: Door | null = null
  let snapshot: VttStateSnapshot | null = null
  let lobby: VttLobby | null = null
  let limiter = createAttemptLimiter(MAX_FAILURES, FAILURE_WINDOW_MS, now)
  let takeHttpEvent = createRateLimiter(EVENTS_PER_SECOND, now)
  let queue: Promise<unknown> = Promise.resolve()
  const whispers = createVttWhispers<Client>({
    tell: ({ connection }, message) => connection.send(JSON.stringify(message)),
    readActors: () => snapshot?.investigators ?? [],
    findSound, onChange: onWhispers, onLost: onWhisperLost, now: now ?? Date.now
  })

  const become = (next: VttBridgeStatus) => {
    status = next
    onStatus(status)
    return status
  }
  const updateClients = () => {
    if (!door) return
    const clients = [...door.clients].flatMap(({ name }) => (name === null ? [] : [name]))
    const hasOutdatedModule = [...door.clients].some(({ isOutdated }) => isOutdated)
    become({ ...status, state: clients.length > 0 ? 'connected' : 'waiting', clients, hasOutdatedModule })
  }
  const stateMessage = () => JSON.stringify({ type: 'state', state: snapshot })
  /** Apart from the state, which changes all the time. A module from before it does not know this message, and ignores it. */
  const lobbyMessage = () => JSON.stringify({ type: 'lobby', appVersion: appVersion(), lobby })
  const tellAll = (message: string) => {
    for (const { connection, name } of door?.clients ?? []) if (name !== null) connection.send(message)
  }

  /** Null when it was accepted. */
  function takeEvent(value: unknown): { error: ErrorName; message?: string } | null {
    let event: VttIncomingEvent
    try {
      event = parseEvent(value)
    } catch (error) {
      // The checks name the field, and never repeat what was in it
      return { error: 'invalid_event', message: error instanceof TypeError ? error.message : 'invalid event' }
    }
    if (event.type === 'investigation.open') {
      if (lobby === null) return { error: 'no_session' }
      if (!lobby.investigations.some(({ id }) => id === event.id)) return { error: 'unknown_investigation' }
    } else if (snapshot === null) return { error: 'no_session' }
    onEvent(event)
    return null
  }

  const takeWhisper = (client: Client, message: Record<string, unknown>) =>
    whispers.take(client, message) ? null : { error: 'invalid_event' as const, message: 'invalid whisper' }

  /** By origin, which a page cannot choose: a hostile site that insists only locks itself out, and not the tabletop. */
  function checkToken(given: string | null, token: string, origin = 'none'): 'unauthorized' | 'too_many_attempts' | null {
    if (limiter.isBlocked(origin)) return 'too_many_attempts'
    if (given !== null && isSameSecret(given, token)) return null
    limiter.fail(origin)
    return 'unauthorized'
  }

  const isAllowedHost = (request: IncomingMessage) =>
    [`${HOST}:${status.port}`, `localhost:${status.port}`].includes((request.headers.host ?? '').toLowerCase())

  async function answer(request: IncomingMessage, response: ServerResponse, token: string): Promise<void> {
    const { origin } = request.headers
    const reply = (code: number, body?: object, headers: Record<string, string> = {}) => {
      // A body that was not read would be taken as the next request
      if (!request.complete) response.setHeader('Connection', 'close')
      response.writeHead(code, { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(body && { 'Content-Type': 'application/json' }), ...headers })
      response.end(body && JSON.stringify(body))
    }
    if (!isAllowedHost(request)) return reply(403, { error: 'forbidden_host' })
    if (!isAllowedOrigin(origin)) return reply(403, { error: 'forbidden_origin' })
    response.setHeader('Vary', 'Origin')
    if (origin !== undefined) response.setHeader('Access-Control-Allow-Origin', origin)

    const url = request.url ?? ''
    const methods = url.startsWith(WHISPER_PATH) ? ['GET'] : { '/api/v1/event': ['POST'], '/api/v1/status': ['GET', 'POST'] }[url]
    if (!methods) return reply(404, { error: 'not_found' })
    if (request.method === 'OPTIONS') {
      return reply(204, undefined, {
        'Access-Control-Allow-Methods': methods.join(', '),
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '600',
        ...(request.headers['access-control-request-private-network'] === 'true' && { 'Access-Control-Allow-Private-Network': 'true' })
      })
    }
    if (!methods.includes(request.method ?? '')) return reply(405, { error: 'method_not_allowed' }, { Allow: [...methods, 'OPTIONS'].join(', ') })

    const refusal = checkToken(/^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1] ?? null, token, origin)
    if (refusal === 'too_many_attempts') return reply(429, { error: refusal }, { 'Retry-After': String(FAILURE_WINDOW_MS / 1000) })
    if (refusal) return reply(401, { error: refusal }, { 'WWW-Authenticate': 'Bearer' })
    if (request.url === '/api/v1/status') return reply(200, { app: 'Tenebrisona', version: API_VERSION, appVersion: appVersion(), lobby, state: snapshot })

    if (url.startsWith(WHISPER_PATH)) {
      const bytes = await readSound(whispers.redeem(url.slice(WHISPER_PATH.length)))
      if (!bytes) return reply(404, { error: 'not_found' })
      response.writeHead(200, {
        'Content-Type': 'application/octet-stream', 'Content-Length': String(bytes.length), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
      })
      return void response.end(bytes)
    }

    if (!takeHttpEvent()) return reply(429, { error: 'rate_limited' }, { 'Retry-After': '1' })
    if (!/^application\/json\s*(;|$)/i.test(request.headers['content-type'] ?? '')) return reply(415, { error: 'json_required' })
    const body = await readBody(request)
    if (body === null) return reply(413, { error: 'too_big' })
    let value: unknown
    try {
      value = JSON.parse(body)
    } catch {
      return reply(400, { error: 'invalid_json' })
    }
    const failure = takeEvent(value)
    if (failure) return reply(failure.error === 'no_session' ? 409 : 400, failure)
    reply(202, { ok: true })
  }

  function connect(request: IncomingMessage, socket: Duplex, head: Buffer, { clients, token }: Door): void {
    if (!isAllowedHost(request) || !isAllowedOrigin(request.headers.origin)) return refuseUpgrade(socket, '403 Forbidden')
    if (request.url !== '/api/v1/ws') return refuseUpgrade(socket, '404 Not Found')
    const { origin } = request.headers
    const unknown = [...clients].filter((client) => client.name === null && client.origin === origin)
    if (unknown.length >= MAX_UNKNOWN_PER_ORIGIN) return refuseUpgrade(socket, '429 Too Many Requests')
    if (clients.size >= MAX_CONNECTIONS) return refuseUpgrade(socket, '503 Service Unavailable')

    const takeMessage = createRateLimiter(EVENTS_PER_SECOND, now)
    const receive = (text: string) => {
      let value: unknown
      try {
        value = JSON.parse(text)
      } catch {
        value = undefined
      }
      const message = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
      if (client.name === null) return authenticate(message)

      // `id` alone is of the modules before 2.0: an event may have an `id` of its own, of what it is about
      const given = message?.requestId ?? message?.id
      const id = typeof given === 'number' || (typeof given === 'string' && given.length <= 64) ? given : undefined
      const failure = !takeMessage() ? { error: 'rate_limited' as const }
        : message === null ? { error: 'invalid_json' as const }
          : typeof message.type === 'string' && message.type.startsWith('whisper.') && message.type !== 'whisper.cue' ? takeWhisper(client, message)
            : takeEvent(message)
      if (failure) connection?.send(JSON.stringify({ type: 'error', ...failure, id }))
      else if (id !== undefined) connection?.send(JSON.stringify({ type: 'ack', id }))
    }
    const authenticate = (message: Record<string, unknown> | null) => {
      const refusal = checkToken(message?.type === 'auth' && typeof message.token === 'string' ? message.token : null, token, origin)
      if (refusal) {
        connection?.send(JSON.stringify({ type: 'error', error: refusal }))
        return connection?.close(CloseCode.policy, refusal)
      }
      clearTimeout(authTimer)
      client.name = asClientName(message?.client)
      client.isOutdated = message !== null && isOutdatedModule(message, moduleVersion())
      connection?.send(lobbyMessage())
      connection?.send(stateMessage())
      updateClients()
    }

    const connection = acceptWebSocket(request, socket, head, {
      maxMessageBytes: MAX_MESSAGE_BYTES,
      onMessage: receive,
      onClose: () => {
        clearTimeout(authTimer)
        clients.delete(client)
        whispers.leave(client)
        if (client.name !== null && door?.clients === clients) updateClients()
      }
    })
    if (!connection) return
    const client: Client = { connection, origin, name: null, isOutdated: false }
    clients.add(client)
    const authTimer = setTimeout(() => connection.close(CloseCode.policy, 'auth_timeout'), AUTH_TIMEOUT_MS)
  }

  async function closeDoor(): Promise<void> {
    if (!door) return
    const { server, clients } = door
    door = null
    const closed = new Promise<void>((resolve) => server.close(() => resolve()))
    server.closeAllConnections()
    for (const { connection } of clients) connection.close(CloseCode.goingAway)
    const timer = setTimeout(() => [...clients].forEach(({ connection }) => connection.terminate()), STOP_GRACE_MS)
    await closed
    clearTimeout(timer)
  }

  async function openDoor(port: number, token: string): Promise<VttBridgeStatus> {
    await closeDoor()
    limiter = createAttemptLimiter(MAX_FAILURES, FAILURE_WINDOW_MS, now)
    takeHttpEvent = createRateLimiter(EVENTS_PER_SECOND, now)
    const server = createServer({ headersTimeout: 5000, requestTimeout: 10_000, connectionsCheckingInterval: 2000, maxHeaderSize: 8 * 1024 }, (request, response) => {
      answer(request, response, token).catch(() => response.destroy())
    })
    const next: Door = { server, token, clients: new Set() }
    server.maxConnections = 4 * MAX_CONNECTIONS
    server.on('upgrade', (request, socket, head) => connect(request, socket, head, next))
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen({ host: HOST, port, exclusive: true }, resolve)
      })
    } catch (error) {
      const isInUse = (error as NodeJS.ErrnoException).code === 'EADDRINUSE'
      return become({ state: 'failed', port, ...NOBODY, failure: isInUse ? 'port_in_use' : 'other' })
    }
    server.on('error', (error) => console.error('[VTT] the server failed', error))
    door = next
    const address = server.address()
    return become({ state: 'waiting', port: typeof address === 'object' && address ? address.port : port, ...NOBODY })
  }

  /** One at a time: turning it on and off quickly ends in the last choice. */
  const inOrder = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task)
    queue = result
    return result
  }

  return {
    status: () => status,
    start: (port, token) => inOrder(() => openDoor(port, token)),
    stop: () => inOrder(async () => {
      await closeDoor()
      return become({ ...status, state: 'off', ...NOBODY })
    }),
    publish: (next) => {
      const before = stateMessage()
      snapshot = next
      whispers.sync()
      const message = stateMessage()
      if (message === before) return
      tellAll(message)
    },
    publishLobby: (next) => {
      const before = lobbyMessage()
      lobby = next
      if (lobbyMessage() !== before) tellAll(lobbyMessage())
    },
    whispers
  }
}
