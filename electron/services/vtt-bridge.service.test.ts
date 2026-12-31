import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import type { IncomingHttpHeaders } from 'node:http'
import { connect } from 'node:net'
import type { AddressInfo } from 'node:net'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_ASSET_SOUND } from '../../src/shared/asset-sound.js'
import type { WhisperLoss } from '../../src/shared/types/whisper.types.js'
import type { VttBridgeStatus, VttIncomingEvent, VttLobby, VttStateSnapshot } from '../../src/shared/types/vtt.types.js'
import { parseVttEvent } from '../main/ipc/vtt-event.js'
import { createVttBridge, isAllowedOrigin } from './vtt-bridge.service.js'
import type { VttBridge } from './vtt-bridge.service.js'

const TOKEN = 'the-right-token-of-this-test'
const EVENT = { type: 'sanity.loss', characterName: 'Harvey', points: 3 }
const SNAPSHOT: VttStateSnapshot = {
  investigation: { id: 1, title: 'A Casa Corbitt' }, isLive: true, isPaused: false, playlists: [], loops: [], effects: [],
  submix: { master: 1, music: 1, ambience: 1, sfx: 1, musicMuted: false, ambienceMuted: false, sfxMuted: false, dialogueMode: false },
  investigators: [], groupSanity: 60, groupThreshold: 'normal', mythosLevel: 1, isVacuum: false, isPushing: false,
  chase: { isActive: false, role: 'flee', style: 'foot', distance: 3, round: 0 }, scenes: []
}

let bridge: VttBridge
let port: number
let time: number
const events: VttIncomingEvent[] = []
const statuses: VttBridgeStatus[] = []

beforeEach(async () => {
  events.length = 0
  statuses.length = 0
  time = 1_000_000
  bridge = createVttBridge({
    parseEvent: parseVttEvent, onEvent: (event) => events.push(event), onStatus: (status) => statuses.push(status), now: () => time,
    moduleVersion: () => '1.2.0', appVersion: () => '0.5.0'
  })
  port = (await bridge.start(0, TOKEN)).port
  bridge.publish(SNAPSHOT)
})
afterEach(() => bridge.stop())

interface Answer { status: number; headers: IncomingHttpHeaders; body: string }

function send(path: string, { method = 'POST', headers = {}, body = '' }: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ host: '127.0.0.1', port, path, method, headers, agent: false }, (response) => {
      let text = ''
      response.on('data', (chunk) => { text += String(chunk) })
      response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: text }))
    })
    request.on('error', reject)
    request.end(body)
  })
}
const auth = { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }
const post = (event: unknown, headers: Record<string, string> = {}) =>
  send('/api/v1/event', { headers: { ...auth, ...headers }, body: typeof event === 'string' ? event : JSON.stringify(event) })

interface Tabletop { socket: WebSocket; messages: Record<string, unknown>[]; lobbies: Record<string, unknown>[]; closed: Promise<CloseEvent> }
async function connectTabletop(first: unknown = { type: 'auth', token: TOKEN, client: 'Foundry VTT' }): Promise<Tabletop> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/v1/ws`)
  const messages: Record<string, unknown>[] = []
  const lobbies: Record<string, unknown>[] = []
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data as string) as Record<string, unknown>
    void (message.type === 'lobby' ? lobbies : messages).push(message)
  }
  const closed = new Promise<CloseEvent>((resolve) => { socket.onclose = resolve })
  await new Promise((resolve) => { socket.onopen = resolve })
  if (first !== null) socket.send(JSON.stringify(first))
  return { socket, messages, lobbies, closed }
}
async function connected(): Promise<Tabletop> {
  const tabletop = await connectTabletop()
  await vi.waitFor(() => expect(tabletop.messages).toHaveLength(1))
  return tabletop
}

describe('where it listens', () => {
  it('is only 127.0.0.1', async () => {
    const others = Object.values(networkInterfaces()).flat().filter((info) => info && info.family === 'IPv4' && !info.internal).map((info) => info!.address)
    // All at once: Windows takes about 2 s to refuse each one, and a computer can have many network adapters
    await Promise.all(['127.0.0.2', ...others].map(async (address) => {
      const failure = await new Promise((resolve) => {
        const socket = connect({ port, host: address })
        socket.on('connect', () => { socket.destroy(); resolve('connected') })
        socket.on('error', (error: NodeJS.ErrnoException) => resolve(error.code))
      })
      expect(failure).toBe('ECONNREFUSED')
    }))
    // The same port is free on another address, so the bridge did not take 0.0.0.0
    const neighbor = createServer()
    await new Promise<void>((resolve, reject) => neighbor.once('error', reject).listen(port, '127.0.0.2', resolve))
    expect((neighbor.address() as AddressInfo).port).toBe(port)
    neighbor.close()
  })

  it('says when the port is in use, without rejecting', async () => {
    const other = createServer()
    await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve))
    const { port: taken } = other.address() as AddressInfo
    expect(await bridge.start(taken, TOKEN)).toEqual({ state: 'failed', port: taken, failure: 'port_in_use', clients: [], hasOutdatedModule: false })
    other.close()
    expect(await bridge.start(taken, TOKEN)).toMatchObject({ state: 'waiting', failure: null })
  })

  it('refuses the name of another site, which is how DNS rebinding arrives', async () => {
    for (const Host of ['evil.example', `evil.example:${port}`, '127.0.0.1', `127.0.0.1:${port + 1}`, `192.168.0.2:${port}`]) {
      expect((await post(EVENT, { Host })).status).toBe(403)
    }
    expect((await post(EVENT, { Host: `localhost:${port}` })).status).toBe(202)
  })
})

describe('origins', () => {
  it('takes the ones that a tabletop has, and refuses what is not a site', () => {
    for (const origin of [undefined, 'http://localhost:30000', 'http://192.168.0.5:30000', 'https://table.forge-vtt.com', 'https://app.roll20.net']) {
      expect(isAllowedOrigin(origin)).toBe(true)
    }
    for (const origin of ['null', '', 'file://', 'chrome-extension://abcdef', 'https://a.com/path', 'https://user@a.com', 'HTTPS://A.com', 'nonsense']) {
      expect(isAllowedOrigin(origin)).toBe(false)
    }
  })

  it('answers CORS only to who asked, and never with credentials', async () => {
    const Origin = 'https://app.roll20.net'
    const preflight = await send('/api/v1/event', {
      method: 'OPTIONS', headers: { Origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Private-Network': 'true' }
    })
    expect(preflight.status).toBe(204)
    expect(preflight.headers).toMatchObject({
      'access-control-allow-origin': Origin, vary: 'Origin', 'access-control-allow-private-network': 'true',
      'access-control-allow-headers': 'Authorization, Content-Type'
    })
    expect(preflight.headers['access-control-allow-credentials']).toBeUndefined()
    expect((await post(EVENT, { Origin })).headers['access-control-allow-origin']).toBe(Origin)
    expect((await post(EVENT)).headers['access-control-allow-origin']).toBeUndefined()

    const refused = await post(EVENT, { Origin: 'null' })
    expect(refused.status).toBe(403)
    expect(refused.headers['access-control-allow-origin']).toBeUndefined()
  })
})

describe('events over HTTP', () => {
  it('takes a valid one, with only the fields of the contract', async () => {
    expect((await post({ ...EVENT, extra: 1 })).status).toBe(202)
    expect(events).toEqual([EVENT])
  })

  it('refuses without the right token, and never repeats what it received', async () => {
    const secret = 'another-token-that-is-wrong'
    for (const headers of [{ Authorization: '' }, { Authorization: `Bearer ${secret}` }, { Authorization: `Basic ${TOKEN}` }]) {
      const { status, body } = await post(EVENT, headers)
      expect([status, body]).toEqual([401, '{"error":"unauthorized"}'])
    }
    // A URL goes to logs
    expect((await send(`/api/v1/status?token=${TOKEN}`, { method: 'GET' })).status).toBe(404)
    expect(events).toEqual([])
  })

  it('lets a hostile site lock out only itself', async () => {
    const hostile = { Origin: 'https://evil.example', Authorization: 'Bearer wrong' }
    for (let i = 0; i < 5; i++) expect((await post(EVENT, hostile)).status).toBe(401)
    expect((await post(EVENT, hostile)).status).toBe(429)
    expect((await post(EVENT)).status).toBe(202)
    expect((await post(EVENT, { Origin: 'http://localhost:30000' })).status).toBe(202)
  })

  it('blocks who fails five times, for a minute, but keeps who was already in', async () => {
    const { socket, messages } = await connected()
    for (let i = 0; i < 5; i++) expect((await post(EVENT, { Authorization: 'Bearer wrong' })).status).toBe(401)
    const blocked = await post(EVENT)
    expect([blocked.status, blocked.headers['retry-after']]).toEqual([429, '60'])
    const late = await connectTabletop()
    expect(await late.closed).toMatchObject({ code: 1008, reason: 'too_many_attempts' })

    socket.send(JSON.stringify({ ...EVENT, id: 1 }))
    await vi.waitFor(() => expect(messages).toContainEqual({ type: 'ack', id: 1 }))
    time += 60_000
    expect((await post(EVENT)).status).toBe(202)
  })

  it('refuses what is not an event in JSON of up to 16 KB', async () => {
    expect((await post(EVENT, { 'Content-Type': 'text/plain' })).status).toBe(415)
    expect((await post('{')).body).toBe('{"error":"invalid_json"}')
    const invalid = await post({ ...EVENT, points: 0 })
    expect([invalid.status, JSON.parse(invalid.body)]).toEqual([400, { error: 'invalid_event', message: 'points must be a number from 1 to 99' }])
    expect((await post('null')).status).toBe(400)
    expect((await post({ ...EVENT, extra: 'x'.repeat(17_000) })).status).toBe(413)
    expect((await post({ ...EVENT, extra: 'x'.repeat(17_000) }, { 'Transfer-Encoding': 'chunked' })).status).toBe(413)
    expect((await post({ ...EVENT, extra: 'x'.repeat(15_000) })).status).toBe(202)
    expect(events).toHaveLength(1)
  })

  it('refuses events while no session is on the screen', async () => {
    bridge.publish(null)
    const { status, body } = await post(EVENT)
    expect([status, body]).toEqual([409, '{"error":"no_session"}'])
    expect(events).toEqual([])
  })

  it('takes thirty per second', async () => {
    const answers = []
    for (let i = 0; i < 32; i++) answers.push((await post(EVENT)).status)
    expect(answers.filter((status) => status === 202)).toHaveLength(30)
    expect(answers.at(-1)).toBe(429)
    time += 1000
    expect((await post(EVENT)).status).toBe(202)
  })

  it('tells the state to who asks with the token', async () => {
    for (const method of ['GET', 'POST']) {
      const { status, body } = await send('/api/v1/status', { method, headers: auth })
      expect([status, JSON.parse(body)]).toEqual([200, { app: 'Tenebrisona', version: 1, appVersion: '0.5.0', lobby: null, state: SNAPSHOT }])
    }
    expect((await send('/api/v1/status', { method: 'GET' })).status).toBe(401)
    expect((await send('/api/v1/event', { method: 'GET', headers: auth })).status).toBe(405)
    expect((await send('/', { method: 'GET', headers: auth })).status).toBe(404)
  })
})

describe('WebSocket', () => {
  it('sends the state on arrival and at each change, and tells who is connected', async () => {
    const { messages, socket } = await connected()
    expect(messages).toEqual([{ type: 'state', state: SNAPSHOT }])
    expect(bridge.status()).toMatchObject({ state: 'connected', clients: ['Foundry VTT'] })
    const changed = { ...SNAPSHOT, mythosLevel: 3 as const }
    bridge.publish(changed)
    bridge.publish({ ...changed })
    bridge.publish(null)
    await vi.waitFor(() => expect(messages.slice(1)).toEqual([{ type: 'state', state: changed }, { type: 'state', state: null }]))
    socket.close()
    await vi.waitFor(() => expect(bridge.status()).toMatchObject({ state: 'waiting', clients: [] }))
  })

  it('tells the Keeper about a module of Foundry that is older than the one of the app, and about nothing else', async () => {
    const isOutdated = async (hello: Record<string, unknown>) => {
      const { socket } = await connectTabletop({ type: 'auth', token: TOKEN, ...hello })
      await vi.waitFor(() => expect(bridge.status().state).toBe('connected'))
      const { hasOutdatedModule } = bridge.status()
      socket.close()
      await vi.waitFor(() => expect(bridge.status()).toMatchObject({ state: 'waiting', hasOutdatedModule: false }))
      return hasOutdatedModule
    }
    const client = 'Foundry VTT 13.350 (CoC7 9.2) · v1.2.0'
    expect(await isOutdated({ client: 'Foundry VTT 13 (CoC7)' })).toBe(true)
    expect(await isOutdated({ client, moduleVersion: '1.1.9' })).toBe(true)
    expect(await isOutdated({ client, moduleVersion: { toString: 1 } })).toBe(true)
    expect(await isOutdated({ client, moduleVersion: '1.2.0' })).toBe(false)
    expect(await isOutdated({ client, moduleVersion: '1.10' })).toBe(false)
    expect(await isOutdated({ client: 'My script' })).toBe(false)
  })

  it('confirms events, and explains errors with the same id', async () => {
    const { socket, messages } = await connected()
    socket.send(JSON.stringify({ ...EVENT, id: 'a' }))
    socket.send(JSON.stringify(EVENT))
    socket.send(JSON.stringify({ type: 'nothing', id: 'b' }))
    socket.send('{')
    await vi.waitFor(() => expect(messages).toHaveLength(4))
    expect(messages.slice(1)).toEqual([
      { type: 'ack', id: 'a' },
      expect.objectContaining({ type: 'error', error: 'invalid_event', id: 'b' }),
      { type: 'error', error: 'invalid_json' }
    ])
    expect(events).toEqual([EVENT, EVENT])
    bridge.publish(null)
    // The number of the request is apart from the one of what the event is about
    bridge.publishLobby({ activeInvestigation: null, investigations: [{ id: 4, title: 'O Horror', type: 'campaign' }] })
    socket.send(JSON.stringify({ type: 'investigation.open', id: 4, requestId: 90 }))
    await vi.waitFor(() => expect(messages.at(-1)).toEqual({ type: 'ack', id: 90 }))
    expect(events.at(-1)).toEqual({ type: 'investigation.open', id: 4 })
    // The bridge has messages of its own that begin with the same word
    const whisper = { type: 'whisper.cue', externalId: 'Actor.a', kind: 'bout' }
    bridge.publish(SNAPSHOT)
    socket.send(JSON.stringify({ ...whisper, requestId: 91 }))
    await vi.waitFor(() => expect(messages.at(-1)).toEqual({ type: 'ack', id: 91 }))
    expect(events.at(-1)).toEqual(whisper)
    bridge.publish(null)

    socket.send(JSON.stringify({ ...EVENT, id: 'c' }))
    await vi.waitFor(() => expect(messages.at(-1)).toEqual({ type: 'error', error: 'no_session', id: 'c' }))
  })

  it('takes a chase from its start to its end, and tells how it goes', async () => {
    const { socket, messages } = await connected()
    const chase: VttIncomingEvent[] = [
      { type: 'chase.start', role: 'flee', style: 'vehicle', distance: 2 }, { type: 'chase.distance', delta: 1 }, { type: 'chase.distance', distance: 4 },
      { type: 'chase.obstacle', result: 'failed', movesDistance: true }, { type: 'chase.end', outcome: 'escaped' }
    ]
    chase.forEach((event, id) => socket.send(JSON.stringify({ ...event, id, extra: 1 })))
    socket.send(JSON.stringify({ type: 'chase.distance', delta: 1, distance: 4, id: 'both' }))
    await vi.waitFor(() => expect(messages).toHaveLength(7))
    expect(messages.slice(1)).toEqual([
      ...chase.map((_event, id) => ({ type: 'ack', id })),
      { type: 'error', error: 'invalid_event', message: 'either delta or distance is required', id: 'both' }
    ])
    expect(events).toEqual(chase)
    const running = { ...SNAPSHOT, chase: { ...SNAPSHOT.chase, isActive: true, round: 1 } }
    bridge.publish(running)
    await vi.waitFor(() => expect(messages.at(-1)).toEqual({ type: 'state', state: running }))
  })

  it('closes on a wrong token, on another first message, and on silence', async () => {
    const wrong = await connectTabletop({ type: 'auth', token: 'wrong' })
    expect(await wrong.closed).toMatchObject({ code: 1008, reason: 'unauthorized' })
    expect(wrong.messages).toEqual([{ type: 'error', error: 'unauthorized' }])
    expect((await (await connectTabletop(EVENT)).closed).code).toBe(1008)

    const started = Date.now()
    const silent = await connectTabletop(null)
    expect(await silent.closed).toMatchObject({ code: 1008, reason: 'auth_timeout' })
    expect(Date.now() - started).toBeGreaterThan(2500)
    expect(events).toEqual([])
    expect(statuses.some(({ state }) => state === 'connected')).toBe(false)
  })

  it('closes on a message over 16 KB, and refuses too many connections', async () => {
    const { socket, closed } = await connected()
    socket.send('x'.repeat(17_000))
    expect((await closed).code).toBe(1009)
    const all = []
    for (let i = 0; i < 16; i++) all.push(await connected())
    const extra = new WebSocket(`ws://127.0.0.1:${port}/api/v1/ws`)
    expect(await new Promise((resolve) => { extra.onopen = () => resolve('open'); extra.onerror = () => resolve('refused') })).toBe('refused')
  })

  it('drops the old connections when the token changes', async () => {
    const { closed } = await connected()
    const { closed: other } = await connected()
    const changed = await bridge.start(port, 'a-new-token')
    expect(changed).toMatchObject({ state: 'waiting', port, clients: [] })
    expect((await closed).code).toBe(1001)
    expect((await other).code).toBe(1001)
    expect((await post(EVENT)).status).toBe(401)
    expect((await post(EVENT, { Authorization: 'Bearer a-new-token' })).status).toBe(202)
  })

  it('closes everything when it stops', async () => {
    const { closed } = await connected()
    expect(await bridge.stop()).toMatchObject({ state: 'off', clients: [] })
    expect((await closed).code).toBe(1001)
    await expect(post(EVENT)).rejects.toThrow('ECONNREFUSED')
  })
})

it('ends in the last choice when it is turned on and off quickly', async () => {
  void bridge.stop()
  void bridge.start(0, TOKEN)
  await bridge.stop()
  expect(bridge.status().state).toBe('off')
})

it('leaves room for the tabletop when somebody opens many connections without the token', async () => {
  const idle = await Promise.all([1, 2, 3].map(() => connectTabletop(null)))
  const fourth = new WebSocket(`ws://127.0.0.1:${port}/api/v1/ws`)
  await new Promise((resolve) => { fourth.onerror = resolve })
  // Another origin is not affected
  const status = await new Promise((resolve, reject) => {
    const request = httpRequest({
      host: '127.0.0.1', port, path: '/api/v1/ws',
      headers: { Connection: 'Upgrade', Upgrade: 'websocket', Origin: 'http://localhost:30000', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': Buffer.alloc(16).toString('base64') }
    })
    request.on('upgrade', (response, socket) => { socket.destroy(); resolve(response.statusCode) })
    request.on('response', (response) => resolve(response.statusCode))
    request.on('error', reject)
    request.end()
  })
  expect(status).toBe(101)
  idle.forEach(({ socket }) => socket.close())
})

describe('without a session', () => {
  const LOBBY: VttLobby = { activeInvestigation: null, investigations: [{ id: 4, title: 'O Horror', type: 'campaign' }] }

  it('tells which investigations there are, apart from the state, and only when they change', async () => {
    bridge.publish(null)
    const { lobbies, messages } = await connected()
    expect(lobbies).toEqual([{ type: 'lobby', appVersion: '0.5.0', lobby: null }])
    bridge.publishLobby(LOBBY)
    bridge.publishLobby({ ...LOBBY })
    bridge.publish(SNAPSHOT)
    await vi.waitFor(() => expect(messages).toHaveLength(2))
    expect(lobbies.slice(1)).toEqual([{ type: 'lobby', appVersion: '0.5.0', lobby: LOBBY }])
    expect(messages[0]).toEqual({ type: 'state', state: null })
  })

  it('opens one that exists, and refuses anything else', async () => {
    bridge.publish(null)
    const open = async (id: number) => {
      const { status, body } = await post({ type: 'investigation.open', id })
      return [status, (JSON.parse(body) as { error?: string }).error]
    }
    expect(await open(4)).toEqual([409, 'no_session'])
    bridge.publishLobby(LOBBY)
    expect(await open(4)).toEqual([202, undefined])
    expect(await open(5)).toEqual([400, 'unknown_investigation'])
    expect((await post(EVENT)).status).toBe(409)
    // Also to change the one that is open
    bridge.publish(SNAPSHOT)
    expect(await open(4)).toEqual([202, undefined])
    expect(events).toEqual([{ type: 'investigation.open', id: 4 }, { type: 'investigation.open', id: 4 }])
  })
})

describe('whispers to who plays by the tabletop', () => {
  let folder: string
  let filePath: string
  const lost: WhisperLoss[] = []
  const onWhispers = vi.fn()
  const investigator = (id: number, externalId: string | null) =>
    ({
      id, externalId, characterName: 'Harvey', sanity: 60, maxSanity: 99, mythos: 0, dayStart: 60, dayLoss: 0, isDead: false,
      phase: 'sane' as const, insanity: null, hasScar: false, bout: null, hasWhisperListener: false
    })
  const session = (...investigators: VttStateSnapshot['investigators']) => bridge.publish({ ...SNAPSHOT, investigators })

  beforeEach(async () => {
    await bridge.stop()
    lost.length = 0
    onWhispers.mockClear()
    folder = mkdtempSync(join(tmpdir(), 'tenebrisona-whispers-'))
    filePath = join(folder, 'Scream in the cellar.ogg')
    writeFileSync(filePath, 'the sound')
    bridge = createVttBridge({
      parseEvent: parseVttEvent, onEvent: () => {}, onStatus: () => {}, onWhispers, onWhisperLost: (loss) => lost.push(loss), now: () => time,
      findSound: ({ kind }) => kind !== 'asset' ? null : ({ filePath, startMs: 100, endMs: null, volume: 0.5, sound: { ...DEFAULT_ASSET_SOUND, pan: 0.5 } })
    })
    port = (await bridge.start(0, TOKEN)).port
    session(investigator(1, 'Actor.a'), investigator(2, 'Actor.b'), investigator(3, null))
  })
  afterEach(() => {
    vi.useRealTimers()
    rmSync(folder, { recursive: true, force: true })
  })

  const say = async (tabletop: Tabletop, message: object) => {
    const id = Math.random()
    tabletop.socket.send(JSON.stringify({ ...message, id }))
    return vi.waitFor(() => {
      const answer = tabletop.messages.find((message) => message.id === id)
      expect(answer).toBeDefined()
      return answer!
    })
  }
  const listening = async (...externalIds: string[]) => {
    const tabletop = await connected()
    await say(tabletop, { type: 'whisper.presence', externalIds })
    return tabletop
  }
  const next = (tabletop: Tabletop, type: string) => vi.waitFor(() => {
    const found = tabletop.messages.findLast((message) => message.type === type)
    expect(found).toBeDefined()
    return found as { id: string; file?: { ticket: string } }
  })
  const media = (ticket: string, headers: Record<string, string> = auth) => send(`/api/v1/whisper/${ticket}`, { method: 'GET', headers })

  it('knows who listens, only among the actors of the session', async () => {
    expect(bridge.whispers.listeners()).toEqual([])
    const tabletop = await listening('Actor.a', 'Actor.stranger')
    expect(bridge.whispers.listeners()).toEqual([{ investigatorId: 1, isPlaying: false }])
    expect(onWhispers).toHaveBeenCalledTimes(1)
    expect(await bridge.whispers.send(2, { kind: 'test' })).toEqual({ cueId: null })
    expect(await bridge.whispers.send(3, { kind: 'test' })).toEqual({ cueId: null })
    tabletop.socket.close()
    await vi.waitFor(() => expect(bridge.whispers.listeners()).toEqual([]))
  })

  it('sends a neutral code, and follows it until the end', async () => {
    const tabletop = await listening('Actor.a')
    const receipt = bridge.whispers.send(1, { kind: 'synth', synth: 'heartbeat' })
    const cue = await next(tabletop, 'whisper')
    expect(cue).toEqual({ type: 'whisper', id: expect.any(String), externalId: 'Actor.a', code: 'a4' })
    await say(tabletop, { type: 'whisper.ack', cueId: cue.id })
    expect(await receipt).toEqual({ cueId: cue.id })
    expect(bridge.whispers.listeners()).toEqual([{ investigatorId: 1, isPlaying: true }])
    await say(tabletop, { type: 'whisper.ended', cueId: cue.id })
    expect(bridge.whispers.listeners()).toEqual([{ investigatorId: 1, isPlaying: false }])
    expect(lost).toEqual([])
  })

  it('gives the file by a ticket that works once, only with the token, and without its title', async () => {
    const tabletop = await listening('Actor.a')
    const receipt = bridge.whispers.send(1, { kind: 'asset', assetId: 9, draw: { pitch: 0, volume: 0, pan: 0 } })
    const cue = await next(tabletop, 'whisper')
    expect(cue.file).toMatchObject({ startMs: 100, endMs: null, pan: 0.5, playbackRate: 1 })
    expect(JSON.stringify(tabletop.messages)).not.toContain('cellar')
    const { ticket } = cue.file!
    expect((await media(ticket, {})).status).toBe(401)
    expect((await media(ticket, { ...auth, Host: 'evil.example' })).status).toBe(403)
    expect((await send(`/api/v1/whisper/${ticket}`, { headers: auth })).status).toBe(405)
    expect(await media(ticket, { ...auth, Origin: 'http://localhost:30000' })).toMatchObject({
      status: 200, body: 'the sound', headers: { 'access-control-allow-origin': 'http://localhost:30000', 'cache-control': 'no-store' }
    })
    expect((await media(ticket)).status).toBe(404)
    expect((await media('../event')).status).toBe(404)
    bridge.whispers.stop(1)
    expect(await receipt).toEqual({ cueId: null, wasStopped: true })
    expect((await next(tabletop, 'whisper.stop')).id).toBe(cue.id)
  })

  it('closes the ticket with its sound, and after half a minute', async () => {
    const tabletop = await listening('Actor.a')
    void bridge.whispers.send(1, { kind: 'asset', assetId: 9 })
    const { file } = await next(tabletop, 'whisper')
    bridge.whispers.stop(1)
    expect((await media(file!.ticket)).status).toBe(404)
    tabletop.messages.length = 0
    void bridge.whispers.send(1, { kind: 'asset', assetId: 9 })
    const second = await next(tabletop, 'whisper')
    time += 30_000
    expect((await media(second.file!.ticket)).status).toBe(404)
    bridge.whispers.stop(1)
  })

  it('tells when a sound that was heard is lost, and not when it never was', async () => {
    const tabletop = await listening('Actor.a', 'Actor.b')
    const refused = bridge.whispers.send(1, { kind: 'test' })
    await say(tabletop, { type: 'whisper.failed', cueId: (await next(tabletop, 'whisper')).id })
    expect(await refused).toEqual({ cueId: null })
    expect(lost).toEqual([])

    const play = async (id: number) => {
      tabletop.messages.length = 0
      const receipt = bridge.whispers.send(id, { kind: 'test' })
      await say(tabletop, { type: 'whisper.ack', cueId: (await next(tabletop, 'whisper')).id })
      return (await receipt).cueId!
    }
    // The player left; then the actor is of nobody; then the browser of the Keeper is gone
    const first = await play(1)
    await say(tabletop, { type: 'whisper.presence', externalIds: ['Actor.b'] })
    expect(lost).toEqual([{ investigatorId: 1, cueId: first }])
    const second = await play(2)
    session(investigator(2, null))
    expect(lost[1]).toEqual({ investigatorId: 2, cueId: second })
    session(investigator(2, 'Actor.b'))
    const third = await play(2)
    tabletop.socket.close()
    await vi.waitFor(() => expect(lost[2]).toEqual({ investigatorId: 2, cueId: third }))
  })

  it('gives up on who never answers', async () => {
    await listening('Actor.a')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const receipt = bridge.whispers.send(1, { kind: 'test' })
    vi.advanceTimersByTime(2500)
    expect(await receipt).toEqual({ cueId: null })
  })

  it('refuses what the module does not say, and what is about the sound of another tabletop', async () => {
    const tabletop = await listening('Actor.a')
    for (const wrong of [
      { type: 'whisper.presence' }, { type: 'whisper.presence', externalIds: [7] }, { type: 'whisper.presence', externalIds: [''] },
      { type: 'whisper.presence', externalIds: Array.from({ length: 101 }, () => 'a') }, { type: 'whisper.ack' }, { type: 'whisper.other', cueId: 'a' }
    ]) expect((await say(tabletop, wrong)).error).toBe('invalid_event')
    const receipt = bridge.whispers.send(1, { kind: 'test' })
    const { id } = await next(tabletop, 'whisper')
    const other = await connected()
    expect((await say(other, { type: 'whisper.ack', cueId: id })).type).toBe('ack')
    expect(bridge.whispers.listeners()).toEqual([{ investigatorId: 1, isPlaying: false }])
    expect((await post({ type: 'whisper.presence', externalIds: ['Actor.b'] })).status).toBe(400)
    bridge.whispers.stop(1)
    await receipt
  })
})
