/**
 * The room of private whispers: a page and a WebSocket for each investigator, on the local network.
 * It listens only on the chosen address, and not on 0.0.0.0, so that the room does not also open
 * on a VPN or on another network of the computer. Changing the address opens it again there, on the same port.
 *
 * It is plain http, because no authority signs a certificate for an address of a home. Who listens to
 * the Wi-Fi of the table can read the whispers; the links are long, random, and only live while the room is open.
 */
import { createHmac, randomBytes } from 'node:crypto'
import { open as openFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { getLocale, t } from '../../src/shared/i18n/index.js'
import { encodeQr } from '../../src/shared/qr/qr.js'
import type {
  LanAddress, PhoneActMessage, PhoneSheet, WhisperCue, WhisperLoss, WhisperReceipt, WhisperRouting, WhisperRoomStatus
} from '../../src/shared/types/whisper.types.js'
import { WHISPER_ROOM_OFF } from '../../src/shared/types/whisper.types.js'
import { listLanAddresses } from './lan-addresses.js'
import { createAttemptLimiter, createRateLimiter, isSameSecret } from './network-guards.js'
import { CloseCode, acceptWebSocket, refuseUpgrade } from './websocket.js'
import type { WebSocketConnection } from './websocket.js'
import { renderWhisperPage } from './whisper-page.js'
import { CLOSE_REVOKED, parseFromPhone } from './whisper-protocol.js'
import type { ToPhone } from './whisper-protocol.js'
import { prepareCue } from './whisper-sound.js'
import type { FileCue, WhisperSound } from './whisper-sound.js'

export interface WhisperLanOptions {
  /** The letters of the titles of the page, as base64 of a WOFF2. */
  titleFont?: string
  /** Read again at each change, so that a new name or a new investigator is there. */
  readInvestigators: (investigationId: number) => { id: number; character_name: string }[]
  /** Null when the sound is not in the library nor in this copy of the app, or is not one that may be whispered. */
  findSound: (cue: FileCue) => WhisperSound | null
  defaultRouting: () => WhisperRouting
  onStatus: (status: WhisperRoomStatus) => void
  onLost: (loss: WhisperLoss) => void
  /** A player did something in the page. `answer` has to be called for the phone to be free to do another thing. */
  onAct: (message: PhoneActMessage) => void
  /** The most likely first. */
  listAddresses?: () => LanAddress[]
  /** Only the tests change these. */
  now?: () => number
  beatMs?: number
}

/** The room of private whispers, on the local network. It opens when `open` is called, and never by itself. */
export interface WhisperLan {
  status: () => WhisperRoomStatus
  /** With port 0, any free one. Resolves when it is open or refused, and never rejects. */
  open: (investigationId: number, port: number) => Promise<WhisperRoomStatus>
  close: () => Promise<WhisperRoomStatus>
  /** Opens there first, and only then closes the old one. The new links come in `onStatus`, not in the answer. */
  chooseAddress: (address: string) => WhisperRoomStatus
  setRouting: (investigatorId: number, mode: WhisperRouting) => WhisperRoomStatus
  renewSeat: (investigatorId: number) => WhisperRoomStatus
  /** After an investigator is created, renamed or deleted. Who left loses the link. */
  syncSeats: () => void
  send: (investigatorId: number, cue: WhisperCue) => Promise<WhisperReceipt>
  stop: (investigatorId: number, cueId?: string) => void
  /** What the pages show. Who is not in it shows nothing but the name. */
  publishSheets: (sheets: readonly PhoneSheet[]) => void
  /** False while no phone shows it. It waits there for one. */
  write: (investigatorId: number, text: string) => boolean
  answer: (investigatorId: number, actId: string, isAccepted: boolean) => void
}

const HEARTBEAT_MS = 3000
/** How often the page has to say that it still runs. */
const BEAT_MS = 2000
/** After this many beats without an answer, the phone froze the page. */
const MISSED_BEATS = 3
/** The delay that counts as a weak signal, and the one that it has to go back to. */
const WEAK_MS = 400
const GOOD_MS = 250
/** A sound that the phone makes starts at once; a file is downloaded and decoded before. */
const SYNTH_ACK_MS = 1000
const FILE_ACK_MS = 4000
const TICKET_MS = 30_000
const MAX_FILE_BYTES = 30 * 1024 * 1024
const MAX_MESSAGE_BYTES = 2048
/** An act that the app did not answer: such as while its window reloads. */
const ACT_MS = 5000
const MESSAGES_PER_SECOND = 20
const MAX_PHONES_PER_SEAT = 6
const MAX_CUES_PER_SEAT = 16
/** Enough for somebody with an old link that insists, and far too few to guess one. */
const MAX_FAILURES = 20
const FAILURE_WINDOW_MS = 60_000
const STOP_GRACE_MS = 200

interface Phone {
  connection: WebSocketConnection
  /** The sound is on. */
  isReady: boolean
  /** When the beat that has no answer yet left. */
  beatAt: number | null
  missedBeats: number
  /** Of an answer, smoothed. */
  delayMs: number
  isWeak: boolean
  /** The one that waits for an answer. Only one at a time: a second touch would lose the Sanity twice. */
  act: { id: string; timer: NodeJS.Timeout } | null
}

const isFrozen = ({ missedBeats }: Phone) => missedBeats >= MISSED_BEATS
const isListening = (phone: Phone) => phone.isReady && !isFrozen(phone)
const isPlaying = ({ cues }: Seat) => [...cues.values()].some(({ playing }) => playing.size > 0)

interface Cue {
  id: string
  /** Null for a sound that the phone makes. */
  file: FileCue | null
  /** Who received it and did not answer yet. */
  waiting: Set<Phone>
  playing: Set<Phone>
  /** The ones that nobody used yet. */
  tickets: Set<string>
  /** Null once somebody confirmed. */
  answer: ((receipt: WhisperReceipt) => void) | null
  timer: NodeJS.Timeout
}

interface Seat {
  investigatorId: number
  name: string
  token: string
  routing: WhisperRouting
  phones: Set<Phone>
  cues: Map<string, Cue>
  /** As the last status said. */
  wasPlaying: boolean
  /** The message with it, as it goes to the phones. */
  sheet: string
  letter: { id: string; text: string } | null
  qr: { url: string; matrix: readonly string[] } | null
}

interface Room {
  investigationId: number
  /** Signs the tickets, and dies with the room. */
  secret: Buffer
  server: Server
  address: string
  port: number
  addresses: LanAddress[]
  seats: Map<number, Seat>
}

const STOPPED: WhisperReceipt = { cueId: null, wasStopped: true }

const newToken = () => randomBytes(24).toString('base64url')

function listen(server: Server, address: string, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen({ host: address, port, exclusive: true }, () => {
      server.off('error', reject)
      server.on('error', (error) => console.error('[Whispers] the server failed', error))
      const bound = server.address()
      resolve(typeof bound === 'object' && bound ? bound.port : port)
    })
  })
}

export function createWhisperLan({
  titleFont, readInvestigators, findSound, defaultRouting, onStatus, onLost, onAct, listAddresses = listLanAddresses, now = Date.now, beatMs = BEAT_MS
}: WhisperLanOptions): WhisperLan {
  let status = WHISPER_ROOM_OFF
  let room: Room | null = null
  let limiter = createAttemptLimiter(MAX_FAILURES, FAILURE_WINDOW_MS, now)
  let queue: Promise<unknown> = Promise.resolve()

  const become = (next: WhisperRoomStatus) => {
    status = next
    onStatus(status)
    return status
  }

  /** The status of the open room, as it is now. */
  function refresh(): WhisperRoomStatus {
    if (!room) return status
    const { investigationId, address, port, addresses, seats } = room
    return become({
      state: 'on', failure: null, investigationId, address, port, addresses,
      seats: [...seats.values()].map((seat) => {
        const { investigatorId, phones, routing, token } = seat
        const joinUrl = `http://${address}:${port}/s/${token}`
        // The status changes with each sound, and the link does not
        const qr = seat.qr?.url === joinUrl ? seat.qr : { url: joinUrl, matrix: encodeQr(joinUrl) }
        seat.qr = qr
        seat.wasPlaying = isPlaying(seat)
        const listening = [...phones].filter(isListening)
        return {
          investigatorId,
          connectedCount: listening.length,
          isWeak: listening.length > 0 && listening.every(({ isWeak }) => isWeak),
          isPlaying: seat.wasPlaying,
          routingMode: routing,
          joinUrl,
          qrSvgMatrix: qr.matrix
        }
      })
    })
  }

  const tell = ({ connection }: Phone, message: ToPhone) => connection.send(JSON.stringify(message))

  // --- The sheet

  const NO_SHEET = JSON.stringify({ type: 'sheet', sheet: null } satisfies ToPhone)
  /** Of the investigators in the last `publishSheets`. A seat that is born later finds its own here. */
  let sheets = new Map<number, string>()

  const answerAct = (phone: Phone, isAccepted: boolean) => {
    if (!phone.act) return
    clearTimeout(phone.act.timer)
    tell(phone, { type: 'answer', id: phone.act.id, isAccepted })
    phone.act = null
  }

  function receiveAct({ investigatorId }: Seat, phone: Phone, id: string, act: PhoneActMessage['act']): void {
    if (phone.act) return tell(phone, { type: 'answer', id, isAccepted: false })
    phone.act = { id, timer: setTimeout(() => answerAct(phone, false), ACT_MS) }
    onAct({ investigatorId, actId: id, act })
  }

  // --- Cues

  /** For the button that stops everything. */
  function tellPlaying(seat: Seat): void {
    if (room?.seats.get(seat.investigatorId) === seat && seat.wasPlaying !== isPlaying(seat)) refresh()
  }

  function endCue(seat: Seat, cue: Cue, receipt: WhisperReceipt = { cueId: null }): void {
    clearTimeout(cue.timer)
    seat.cues.delete(cue.id)
    cue.answer?.(receipt)
    cue.answer = null
    tellPlaying(seat)
  }

  function stopCue(seat: Seat, cue: Cue, receipt?: WhisperReceipt): void {
    for (const phone of seat.phones) tell(phone, { type: 'stop', id: cue.id })
    endCue(seat, cue, receipt)
  }

  /** The phone will not play this one. When nobody else will, the table has to know. */
  function dropFromCue(seat: Seat, cue: Cue, phone: Phone): void {
    const hadIt = cue.waiting.delete(phone) || cue.playing.delete(phone)
    if (!hadIt || cue.waiting.size + cue.playing.size > 0) return
    const wasConfirmed = cue.answer === null
    endCue(seat, cue)
    if (wasConfirmed) onLost({ investigatorId: seat.investigatorId, cueId: cue.id })
  }

  /** Asks the page if it still runs, and learns how far it is from the last answer. */
  function beat(seat: Seat, phone: Phone): void {
    if (phone.beatAt === null) {
      phone.beatAt = now()
      return tell(phone, { type: 'ping' })
    }
    if (isFrozen(phone)) return
    phone.missedBeats++
    const wasWeak = phone.isWeak
    phone.isWeak = true
    if (isFrozen(phone)) {
      // What was already scheduled may still sound, or go on when the page wakes up: the table has it now
      for (const { id, waiting, playing } of seat.cues.values()) if (waiting.has(phone) || playing.has(phone)) tell(phone, { type: 'stop', id })
      dropFromCues(seat, phone)
    }
    if (phone.isReady && (!wasWeak || isFrozen(phone))) refresh()
  }

  function receiveBeat(phone: Phone): void {
    if (phone.beatAt === null) return
    const delay = now() - phone.beatAt
    const wasWeak = phone.isWeak
    const wasFrozen = isFrozen(phone)
    phone.beatAt = null
    phone.missedBeats = 0
    // What it took to wake up says nothing about the network
    if (!wasFrozen) phone.delayMs += (delay - phone.delayMs) * 0.3
    phone.isWeak = phone.delayMs > (wasWeak ? GOOD_MS : WEAK_MS)
    if (phone.isReady && (wasFrozen || phone.isWeak !== wasWeak)) refresh()
  }

  const dropFromCues = (seat: Seat, phone: Phone) => [...seat.cues.values()].forEach((cue) => dropFromCue(seat, cue, phone))

  // --- Tickets of files

  const sign = (content: string, secret: Buffer) => createHmac('sha256', secret).update(content).digest('base64url')

  function createTicket({ secret }: Room, seat: Seat, cue: Cue): string {
    const nonce = randomBytes(9).toString('base64url')
    cue.tickets.add(nonce)
    const content = Buffer.from(JSON.stringify([cue.id, seat.investigatorId, now() + TICKET_MS, nonce])).toString('base64url')
    return `${content}.${sign(content, secret)}`
  }

  /** The sound of a ticket, which works once, only for its seat, and while the cue lasts. */
  function redeemTicket({ secret }: Room, seat: Seat, ticket: string): WhisperSound | null {
    const [content, signature, ...rest] = ticket.split('.')
    if (!signature || rest.length > 0 || !isSameSecret(signature, sign(content, secret))) return null
    const [cueId, investigatorId, expiresAt, nonce] =
      JSON.parse(Buffer.from(content, 'base64url').toString('utf8')) as [string, number, number, string]
    const cue = seat.cues.get(cueId)
    if (investigatorId !== seat.investigatorId || now() >= expiresAt || !cue?.file || !cue.tickets.delete(nonce)) return null
    return findSound(cue.file)
  }

  // --- The server

  const findSeat = (token: string): Seat | null => {
    let found: Seat | null = null
    // Looks at all of them, so that the time does not tell which one was close
    for (const seat of room?.seats.values() ?? []) if (isSameSecret(seat.token, token)) found = seat
    return found
  }
  const sourceOf = (request: IncomingMessage) => request.socket.remoteAddress ?? ''
  const hostOf = ({ address, port }: Room) => `${address}:${port}`
  /** The same for everything that is not here, so that it never tells that a link was almost right. */
  const notFoundBody = () => t('seat.revoked')

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const reply = (code: number, body: string, headers: Record<string, string>) => {
      response.writeHead(code, {
        'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
        'Content-Length': String(Buffer.byteLength(body)), ...headers
      })
      response.end(body)
    }
    const plain = { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Security-Policy': "default-src 'none'" }
    const refuse = () => reply(404, notFoundBody(), plain)

    if (!room || request.headers.host !== hostOf(room)) return refuse()
    const path = request.url ?? ''
    if (request.method !== 'GET' || !/^\/(s|whisper-media)\//.test(path)) return refuse()
    const source = sourceOf(request)
    if (limiter.isBlocked(source)) return reply(429, '', { ...plain, 'Retry-After': String(FAILURE_WINDOW_MS / 1000) })

    if (path.startsWith('/s/')) {
      const seat = findSeat(path.slice(3))
      if (!seat) {
        limiter.fail(source)
        return refuse()
      }
      const nonce = randomBytes(16).toString('base64')
      const host = hostOf(room)
      return reply(200, renderWhisperPage({ name: seat.name, locale: getLocale(), nonce, titleFont }), {
        'Content-Type': 'text/html; charset=utf-8',
        // The icon of the page and the hum that keeps the page awake are data: URLs
        'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; ` +
          `connect-src http://${host} ws://${host}; media-src data:; img-src data:; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
      })
    }

    const seat = findSeat(/^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1] ?? '')
    const sound = seat && redeemTicket(room, seat, path.slice('/whisper-media/'.length))
    if (!sound) {
      limiter.fail(source)
      return refuse()
    }
    const file = await openFile(sound.filePath).catch(() => null)
    if (!file) return refuse()
    try {
      const { size } = await file.stat()
      if (size > MAX_FILE_BYTES) return refuse()
      response.writeHead(200, {
        'Content-Type': 'application/octet-stream', 'Content-Length': String(size),
        'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff'
      })
      // The end is fixed: a file that grows meanwhile would pass the length that was told
      if (size === 0) response.end()
      else await pipeline(file.createReadStream({ end: size - 1, autoClose: false }), response)
    } finally {
      await file.close()
    }
  }

  function connect(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const refuse = () => {
      const body = notFoundBody()
      refuseUpgrade(socket, '404 Not Found', { 'Content-Type': 'text/plain; charset=utf-8' }, body)
    }
    if (!room || request.headers.host !== hostOf(room) || request.headers.origin !== `http://${hostOf(room)}`) return refuse()
    const token = /^\/s\/([^/]+)\/ws$/.exec(request.url ?? '')?.[1]
    if (!token) return refuse()
    const source = sourceOf(request)
    if (limiter.isBlocked(source)) return refuseUpgrade(socket, '429 Too Many Requests')
    const seat = findSeat(token)
    if (!seat) {
      limiter.fail(source)
      return refuse()
    }
    if (seat.phones.size >= MAX_PHONES_PER_SEAT) return refuseUpgrade(socket, '503 Service Unavailable')

    const takeMessage = createRateLimiter(MESSAGES_PER_SECOND, now)
    const connection = acceptWebSocket(request, socket, head, {
      maxMessageBytes: MAX_MESSAGE_BYTES,
      heartbeatMs: HEARTBEAT_MS,
      onMessage: (text) => {
        const message = parseFromPhone(text)
        if (!message || !takeMessage()) return connection?.close(CloseCode.policy)
        if (message.type === 'pong') return receiveBeat(phone)
        if (message.type === 'act') return receiveAct(seat, phone, message.id, message.act)
        if (message.type === 'ready' || message.type === 'suspended') {
          const isReady = message.type === 'ready'
          if (isReady === phone.isReady) return
          phone.isReady = isReady
          if (!isReady) dropFromCues(seat, phone)
          return void refresh()
        }
        const cue = seat.cues.get(message.id)
        if (!cue) return
        if (message.type === 'failed') return dropFromCue(seat, cue, phone)
        if (message.type === 'ended') {
          if (cue.playing.has(phone)) endCue(seat, cue)
          return
        }
        if (!cue.waiting.delete(phone)) return
        cue.playing.add(phone)
        clearTimeout(cue.timer)
        cue.answer?.({ cueId: cue.id })
        cue.answer = null
        tellPlaying(seat)
      },
      onClose: () => {
        clearInterval(beats)
        clearTimeout(phone.act?.timer)
        if (!seat.phones.delete(phone)) return
        dropFromCues(seat, phone)
        if (phone.isReady) refresh()
      }
    })
    if (!connection) return
    const phone: Phone = { connection, isReady: false, beatAt: null, missedBeats: 0, delayMs: 0, isWeak: false, act: null }
    const beats = setInterval(() => beat(seat, phone), beatMs)
    seat.phones.add(phone)
    tell(phone, { type: 'name', name: seat.name })
    connection.send(seat.sheet)
    if (seat.letter) tell(phone, { type: 'letter', ...seat.letter })
  }

  function createRoomServer(): Server {
    const server = createServer({ headersTimeout: 5000, requestTimeout: 10_000, connectionsCheckingInterval: 2000, maxHeaderSize: 8 * 1024 }, (request, response) => {
      answer(request, response).catch(() => response.destroy())
    })
    server.maxConnections = 128
    server.on('upgrade', connect)
    return server
  }

  /** The phones leave the seat now, and hear why right after. */
  function dropPhones(seat: Seat, code: number): void {
    const phones = [...seat.phones]
    seat.phones.clear()
    for (const phone of phones) {
      dropFromCues(seat, phone)
      phone.connection.close(code)
    }
    setTimeout(() => phones.forEach(({ connection }) => connection.terminate()), STOP_GRACE_MS)
  }

  async function closeServer(server: Server): Promise<void> {
    const closed = new Promise<void>((resolve) => server.close(() => resolve()))
    server.closeAllConnections()
    await closed
  }

  async function closeRoom(): Promise<void> {
    if (!room) return
    const { server, seats } = room
    room = null
    for (const seat of seats.values()) dropPhones(seat, CloseCode.goingAway)
    await closeServer(server)
  }

  const newSeat = (investigatorId: number, name: string): Seat =>
    ({ investigatorId, name, token: newToken(), routing: defaultRouting(), phones: new Set(), cues: new Map(), wasPlaying: false, sheet: sheets.get(investigatorId) ?? NO_SHEET, letter: null, qr: null })

  const failWith = (failure: WhisperRoomStatus['failure'], addresses: LanAddress[]) =>
    become({ ...WHISPER_ROOM_OFF, state: 'failed', failure, addresses })

  async function openRoom(investigationId: number, port: number): Promise<WhisperRoomStatus> {
    const addresses = listAddresses()
    if (room?.investigationId === investigationId) {
      room.addresses = addresses
      if (addresses.length === 0 || addresses.some(({ address }) => address === room?.address)) return refresh()
      // The computer changed networks: the same seats go to the new address
      await moveRoom(room, addresses[0].address)
      return status
    }
    await closeRoom()
    if (addresses.length === 0) return failWith('no_network', addresses)
    limiter = createAttemptLimiter(MAX_FAILURES, FAILURE_WINDOW_MS, now)
    const server = createRoomServer()
    const [{ address }] = addresses
    let boundPort: number
    try {
      boundPort = await listen(server, address, port)
    } catch (error) {
      return failWith((error as NodeJS.ErrnoException).code === 'EADDRINUSE' ? 'port_in_use' : 'other', addresses)
    }
    const seats = readInvestigators(investigationId).map(({ id, character_name }) => [id, newSeat(id, character_name)] as const)
    room = { investigationId, secret: randomBytes(32), server, address, port: boundPort, addresses, seats: new Map(seats) }
    return refresh()
  }

  /** The old address only closes once the new one is open. */
  async function moveRoom(target: Room, address: string): Promise<void> {
    if (room !== target || target.address === address) return
    const server = createRoomServer()
    try {
      await listen(server, address, target.port)
    } catch (error) {
      console.error('[Whispers] the address did not open', error)
      refresh()
      return
    }
    const old = target.server
    Object.assign(target, { server, address })
    for (const seat of target.seats.values()) dropPhones(seat, CloseCode.goingAway)
    refresh()
    await closeServer(old)
  }

  /** One at a time, in the order that they were asked. */
  const inOrder = <T>(task: () => Promise<T>): Promise<T> => {
    const result = queue.then(task)
    queue = result.catch(() => {})
    return result
  }

  return {
    status: () => status,
    open: (investigationId, port) => inOrder(async () => {
      try {
        return await openRoom(investigationId, port)
      } catch (error) {
        console.error('[Whispers] the room did not open', error)
        await closeRoom()
        return failWith('other', [])
      }
    }),
    close: () => inOrder(async () => {
      await closeRoom()
      return become(WHISPER_ROOM_OFF)
    }),
    chooseAddress: (address) => {
      const target = room
      if (!target || !target.addresses.some((known) => known.address === address)) return status
      void inOrder(() => moveRoom(target, address))
      return status
    },
    setRouting: (investigatorId, mode) => {
      const seat = room?.seats.get(investigatorId)
      if (!seat) return status
      seat.routing = mode
      return refresh()
    },
    renewSeat: (investigatorId) => {
      const seat = room?.seats.get(investigatorId)
      if (!seat) return status
      seat.token = newToken()
      // Whoever had the old link is not who the letter was for
      seat.letter = null
      dropPhones(seat, CLOSE_REVOKED)
      return refresh()
    },
    syncSeats: () => {
      if (!room) return
      const { seats, investigationId } = room
      const people = readInvestigators(investigationId)
      for (const [id, seat] of seats) {
        if (people.some((person) => person.id === id)) continue
        // Nobody is left to hear it, at the table either
        for (const cue of [...seat.cues.values()]) stopCue(seat, cue, STOPPED)
        seats.delete(id)
        dropPhones(seat, CLOSE_REVOKED)
      }
      room.seats = new Map(people.map(({ id, character_name: name }) => {
        const seat = seats.get(id) ?? newSeat(id, name)
        if (seat.name !== name) {
          seat.name = name
          for (const phone of seat.phones) tell(phone, { type: 'name', name })
        }
        return [id, seat]
      }))
      refresh()
    },
    send: async (investigatorId, cue) => {
      const target = room
      const seat = target?.seats.get(investigatorId)
      const phones = seat ? [...seat.phones].filter(isListening) : []
      if (!target || !seat || phones.length === 0) return { cueId: null }
      const prepared = prepareCue(cue, findSound, MAX_FILE_BYTES)
      if (!prepared) return { cueId: null }
      const { file, code } = prepared

      return new Promise((resolve) => {
        const sent: Cue = {
          id: randomBytes(9).toString('base64url'),
          file: file?.cue ?? null,
          waiting: new Set(phones),
          playing: new Set(),
          tickets: new Set(),
          answer: resolve,
          timer: setTimeout(() => stopCue(seat, sent), file ? FILE_ACK_MS : SYNTH_ACK_MS)
        }
        // A page that never says that they ended does not pile them up
        if (seat.cues.size >= MAX_CUES_PER_SEAT) stopCue(seat, seat.cues.values().next().value!)
        seat.cues.set(sent.id, sent)
        for (const phone of phones) {
          if (file) tell(phone, { type: 'cue', id: sent.id, file: { ticket: createTicket(target, seat, sent), ...file.playback }, ...code })
          else if (code) tell(phone, { type: 'cue', id: sent.id, ...code })
        }
      })
    },
    stop: (investigatorId, cueId) => {
      const seat = room?.seats.get(investigatorId)
      for (const cue of [...(seat?.cues.values() ?? [])]) if (cueId === undefined || cue.id === cueId) stopCue(seat!, cue, STOPPED)
    },
    publishSheets: (list) => {
      sheets = new Map(list.map(({ investigatorId, ...sheet }) => [investigatorId, JSON.stringify({ type: 'sheet', sheet } satisfies ToPhone)]))
      for (const seat of room?.seats.values() ?? []) {
        const sheet = sheets.get(seat.investigatorId) ?? NO_SHEET
        if (sheet === seat.sheet) continue
        seat.sheet = sheet
        for (const { connection } of seat.phones) connection.send(sheet)
      }
    },
    write: (investigatorId, text) => {
      const seat = room?.seats.get(investigatorId)
      if (!seat) return false
      seat.letter = { id: randomBytes(9).toString('base64url'), text }
      for (const phone of seat.phones) tell(phone, { type: 'letter', ...seat.letter })
      return [...seat.phones].some((phone) => !isFrozen(phone))
    },
    answer: (investigatorId, actId, isAccepted) => {
      for (const phone of room?.seats.get(investigatorId)?.phones ?? []) if (phone.act?.id === actId) answerAct(phone, isAccepted)
    }
  }
}
