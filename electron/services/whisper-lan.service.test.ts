import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import type { IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocale } from '../../src/shared/i18n/index.js'
import { DEFAULT_ASSET_SOUND } from '../../src/shared/asset-sound.js'
import { BOUT_KINDS } from '../../src/shared/types/sanity.types.js'
import { WHISPER_SYNTHS } from '../../src/shared/types/whisper.types.js'
import type { LanAddress, PhoneActMessage, PhoneSheet, WhisperCue, WhisperLoss, WhisperReceipt, WhisperRoomStatus } from '../../src/shared/types/whisper.types.js'
import { createWhisperLan } from './whisper-lan.service.js'
import type { WhisperLan } from './whisper-lan.service.js'
import type { PhoneFile } from './whisper-protocol.js'
import type { FileCue, WhisperSound } from './whisper-sound.js'

const folder = mkdtempSync(join(tmpdir(), 'tenebrisona-whispers-'))
const filePath = join(folder, 'The Secret Cellar.ogg')
writeFileSync(filePath, 'sound of the file')
afterAll(() => rmSync(folder, { recursive: true, force: true }))

let room: WhisperLan
let people: { id: number; character_name: string }[]
let addresses: LanAddress[]
let sounds: Map<number | string, WhisperSound>
let time: number
const BEAT_MS = 100
const losses: WhisperLoss[] = []
const statuses: WhisperRoomStatus[] = []
/** The app finds the file of a cue by one of these. */
const keyOf = (cue: FileCue) => cue.kind === 'asset' ? cue.assetId : cue.kind === 'app_stinger' ? cue.stingerId : cue.kind === 'bout' ? cue.bout : cue.synth
const acts: PhoneActMessage[] = []

beforeEach(async () => {
  losses.length = 0
  acts.length = 0
  statuses.length = 0
  time = 1_000_000
  people = [{ id: 1, character_name: 'Harvey <b>Walters</b>' }, { id: 2, character_name: 'Ærinne' }]
  addresses = [{ address: '127.0.0.1', name: 'Wi-Fi' }, { address: '127.0.0.2', name: 'Ethernet' }]
  sounds = new Map([[7, { filePath, startMs: 100, endMs: 900, volume: 0.5, sound: DEFAULT_ASSET_SOUND }]])
  room = createWhisperLan({
    readInvestigators: () => people, findSound: (cue) => sounds.get(keyOf(cue)) ?? null, defaultRouting: () => 'private',
    onStatus: (status) => statuses.push(status), onLost: (loss) => losses.push(loss), onAct: (message) => acts.push(message), listAddresses: () => addresses, now: () => time, beatMs: BEAT_MS
  })
  await room.open(5, 0)
})
afterEach(async () => {
  setLocale('pt-BR')
  await room.close()
})

const seatOf = (id: number) => room.status().seats.find(({ investigatorId }) => investigatorId === id)!
const tokenOf = (id: number) => seatOf(id).joinUrl.split('/s/')[1]

interface Answer { status: number; headers: IncomingHttpHeaders; body: string }
function get(path: string, headers: Record<string, string> = {}, method = 'GET'): Promise<Answer> {
  const { address, port } = room.status()
  return new Promise((resolve, reject) => {
    const request = httpRequest({ host: address, port, path, method, headers, agent: false }, (response) => {
      let body = ''
      response.on('data', (chunk) => { body += String(chunk) })
      response.on('end', () => {
        delete response.headers.date
        resolve({ status: response.statusCode ?? 0, headers: response.headers, body })
      })
    })
    request.on('error', reject)
    request.end()
  })
}

type Received = { type: string; id: string; text?: string; isAccepted?: boolean; sheet?: Partial<PhoneSheet> | null; code?: string; seconds?: number; name?: string; file?: PhoneFile; trajectory?: PhoneFile['trajectory'] }
/** The client of Node takes no headers in its types, but accepts them. */
function openSocket(url: string, origin = new URL(url).origin.replace('ws:', 'http:')): WebSocket {
  return new (WebSocket as unknown as new (url: string, options: object) => WebSocket)(url, { headers: { Origin: origin } })
}
/** `beats` says what the page does with the question of each beat: by default, it answers at once. */
async function connectPhone(id: number, { isReady = true, answer, beats = (reply) => reply() }: {
  isReady?: boolean; answer?: 'ack'; beats?: (reply: () => void) => void
} = {}) {
  const socket = openSocket(`${seatOf(id).joinUrl.replace('http:', 'ws:')}/ws`)
  const messages: Received[] = []
  const say = (message: object) => socket.send(JSON.stringify(message))
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data as string) as Received
    if (message.type === 'ping') return beats(() => say({ type: 'pong' }))
    messages.push(message)
    if (answer && message.type === 'cue') say({ type: answer, id: message.id })
  }
  const closed = new Promise<number>((resolve) => { socket.onclose = ({ code }) => resolve(code) })
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  const before = seatOf(id).connectedCount
  if (isReady) {
    say({ type: 'ready' })
    await vi.waitFor(() => expect(seatOf(id).connectedCount).toBe(before + 1))
  }
  const cue = async () => {
    await vi.waitFor(() => expect(messages.some(({ type }) => type === 'cue')).toBe(true))
    return messages.findLast(({ type }) => type === 'cue')!
  }
  return { socket, messages, say, closed, cue }
}
const connectionFails = (url: string, origin?: string) => new Promise<boolean>((resolve) => {
  const socket = openSocket(url, origin)
  socket.onopen = () => { socket.close(); resolve(false) }
  socket.onerror = () => resolve(true)
})

describe('the room', () => {
  it('gives each investigator a long link of their own, on the best address', () => {
    const { seats, ...status } = room.status()
    expect(status).toMatchObject({ state: 'on', failure: null, investigationId: 5, address: '127.0.0.1', addresses })
    expect(status.port).toBeGreaterThan(1023)
    expect(seats).toMatchObject([{ investigatorId: 1, connectedCount: 0, routingMode: 'private' }, { investigatorId: 2 }])
    expect(tokenOf(1)).toMatch(/^[\w-]{32}$/)
    expect(tokenOf(1)).not.toBe(tokenOf(2))
    expect(seats[0].qrSvgMatrix.length).toBeGreaterThan(20)
  })

  it('stays as it is when the same investigation opens it again, and changes everything with another', async () => {
    const before = room.status()
    expect(await room.open(5, 0)).toEqual(before)
    const after = await room.open(6, 0)
    expect(after.investigationId).toBe(6)
    expect(after.seats[0].joinUrl.split('/s/')[1]).not.toBe(before.seats[0].joinUrl.split('/s/')[1])
  })

  it('fails without a network and on a port in use, without rejecting', async () => {
    const other = createServer()
    await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve))
    expect(await room.open(6, (other.address() as AddressInfo).port)).toMatchObject({ state: 'failed', failure: 'port_in_use', seats: [] })
    other.close()
    addresses = []
    expect(await room.open(6, 0)).toMatchObject({ state: 'failed', failure: 'no_network' })
  })

  it('moves to another address on the same port, with the same seats', async () => {
    const { port } = room.status()
    const token = tokenOf(1)
    const { closed } = await connectPhone(1)
    room.chooseAddress('127.0.0.9')
    room.chooseAddress('127.0.0.2')
    await vi.waitFor(() => expect(room.status().address).toBe('127.0.0.2'))
    expect(seatOf(1)).toMatchObject({ joinUrl: `http://127.0.0.2:${port}/s/${token}`, connectedCount: 0 })
    expect(await closed).toBe(1001)
    expect((await get(`/s/${token}`)).status).toBe(200)
    // Nothing is left on the old address
    const neighbor = createServer()
    await vi.waitFor(() => new Promise<void>((resolve, reject) => neighbor.once('error', reject).listen(port!, '127.0.0.1', resolve)))
    neighbor.close()
  })

  it('follows the computer to another network when it is opened again', async () => {
    const token = tokenOf(1)
    addresses = [{ address: '127.0.0.3', name: 'Wi-Fi' }]
    expect(await room.open(5, 0)).toMatchObject({ state: 'on', address: '127.0.0.3' })
    expect(tokenOf(1)).toBe(token)
  })

  it('closes with everybody inside', async () => {
    const { closed } = await connectPhone(1)
    expect(await room.close()).toMatchObject({ state: 'off', seats: [], address: null })
    expect(await closed).toBe(1001)
  })
})

describe('the page', () => {
  it('has a strict policy, and only the name of its own investigator', async () => {
    const { status, headers, body } = await get(`/s/${tokenOf(1)}`)
    expect(status).toBe(200)
    const policy = headers['content-security-policy'] as string
    const nonce = /script-src 'nonce-([^']+)'/.exec(policy)![1]
    expect(policy).toContain("default-src 'none'")
    expect(policy).not.toContain('unsafe')
    expect(body.match(/<(script|style)[^>]*>/g)).toEqual([`<style nonce="${nonce}">`, `<script nonce="${nonce}">`])
    expect(headers).toMatchObject({
      'referrer-policy': 'no-referrer', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY'
    })
    expect(body).toContain('Harvey &lt;b&gt;Walters&lt;/b&gt;')
    expect(body).toContain('Abrir o tomo')
    expect(body).not.toContain('Ærinne')
    expect(body).not.toContain(tokenOf(1))
    expect(body).not.toContain(tokenOf(2))
    // Names from the table of bouts would tell the player what is about to happen
    // `abyss` is also a range of Sanity, which the page tells. `whisper` is in the address of the files, which every sound shares
    for (const word of [...BOUT_KINDS, ...WHISPER_SYNTHS.filter((synth) => synth !== 'whisper' && synth !== 'abyss'), 'cellar']) expect(body.toLowerCase()).not.toContain(word)
    expect((await get(`/s/${tokenOf(1)}`)).headers['content-security-policy']).not.toBe(policy)
  })

  it('is in the language of the app', async () => {
    setLocale('en-US')
    const { body } = await get(`/s/${tokenOf(2)}`)
    expect(body).toContain('<html lang="en-US"')
    expect(body).toContain('Open the tome')
  })

  it('gives the same answer to everything else', async () => {
    const token = tokenOf(1)
    const almost = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')
    const wanted = await get('/')
    expect(wanted.status).toBe(404)
    for (const path of [`/s/${almost}`, '/s/', '/s', `/s/${token}/`, `/s/${token}/../${token}`, `/S/${token}`, `/s/${token}?a`,
      '/whisper-media/7', '/whisper-media/../../etc/passwd', '/whisper-media/%2e%2e%2fsecret', '//s/', '/favicon.ico', `/s/${token}/ws`]) {
      expect(await get(path), path).toEqual(wanted)
    }
    expect(await get(`/s/${token}`, { Host: 'evil.example' })).toEqual(wanted)
    expect(await get(`/s/${token}`, {}, 'POST')).toEqual(wanted)
  })

  it('stops who tries many links, and forgets it after a minute', async () => {
    for (let i = 0; i < 20; i++) expect((await get(`/s/guess-${i}`)).status).toBe(404)
    expect((await get('/s/guess')).status).toBe(429)
    expect((await get(`/s/${tokenOf(1)}`)).status).toBe(429)
    time += 60_000
    expect((await get(`/s/${tokenOf(1)}`)).status).toBe(200)
  })

  it('opens the socket only for itself', async () => {
    const url = `${seatOf(1).joinUrl.replace('http:', 'ws:')}/ws`
    for (const origin of ['http://evil.example', 'null', `https://${new URL(url).host}`]) expect(await connectionFails(url, origin)).toBe(true)
    expect(await connectionFails(url.replace(tokenOf(1), 'wrong'))).toBe(true)
    expect(await connectionFails(url)).toBe(false)
  })
})

describe('cues', () => {
  it('counts a phone only while its sound is on', async () => {
    const { say, messages } = await connectPhone(1, { isReady: false })
    await vi.waitFor(() => expect(messages).toEqual([{ type: 'name', name: 'Harvey <b>Walters</b>' }, { type: 'sheet', sheet: null }]))
    expect(await room.send(1, { kind: 'test' })).toEqual({ cueId: null })
    say({ type: 'ready' })
    await vi.waitFor(() => expect(seatOf(1).connectedCount).toBe(1))
    say({ type: 'suspended' })
    await vi.waitFor(() => expect(seatOf(1).connectedCount).toBe(0))
  })

  it('leaves out a phone that froze the page, and takes it back when it wakes up', async () => {
    let isFrozen = false
    let wake = () => {}
    const { cue, say, messages } = await connectPhone(1, { beats: (reply) => { if (isFrozen) wake = reply; else reply() } })
    const sent = room.send(1, { kind: 'bout', bout: 'paranoia', seconds: 8 })
    const { id } = await cue()
    say({ type: 'ack', id })
    expect(await sent).toEqual({ cueId: id })
    isFrozen = true
    await vi.waitFor(() => expect(seatOf(1)).toMatchObject({ connectedCount: 0, isWeak: false }), 2000)
    expect(losses).toEqual([{ investigatorId: 1, cueId: id }])
    // The table took it: the phone must not go on with it when it wakes up
    await vi.waitFor(() => expect(messages.at(-1)).toEqual({ type: 'stop', id }))
    expect(await room.send(1, { kind: 'test' })).toEqual({ cueId: null })
    isFrozen = false
    wake()
    await vi.waitFor(() => expect(seatOf(1)).toMatchObject({ connectedCount: 1, isWeak: false }))
  })

  it('tells when the phone answers late, and when it is good again', async () => {
    let delay = 900
    await connectPhone(1, { beats: (reply) => { time += delay; reply() } })
    await vi.waitFor(() => expect(seatOf(1)).toMatchObject({ connectedCount: 1, isWeak: true }), 2000)
    delay = 20
    await vi.waitFor(() => expect(seatOf(1).isWeak).toBe(false), 2000)
  })

  it('go only to their own seat, with a code that says nothing', async () => {
    const harvey = await connectPhone(1, { answer: 'ack' })
    const other = await connectPhone(2, { answer: 'ack' })
    const { cueId } = await room.send(1, { kind: 'bout', bout: 'paranoia', seconds: 8 })
    expect(await harvey.cue()).toEqual({ type: 'cue', id: cueId, code: 'b4', seconds: 8 })
    await room.send(1, { kind: 'synth', synth: 'steps' })
    expect((await harvey.cue()).code).toBe('a1')
    expect(other.messages.map(({ type }) => type)).toEqual(['name', 'sheet'])
  })

  it('plays the recordings of the app, and keeps the code for a copy without them', async () => {
    const recording = { filePath, startMs: 0, endMs: 8000, volume: 0.88, sound: { ...DEFAULT_ASSET_SOUND, fade_out_ms: 1400 } }
    sounds = new Map<string | number, WhisperSound>([['paranoia', recording], ['steps', { ...recording, endMs: null }]])
    const { cue } = await connectPhone(1, { answer: 'ack' })
    await room.send(1, { kind: 'bout', bout: 'paranoia', seconds: 8 })
    expect(await cue()).toMatchObject({ code: 'b4', seconds: 8, file: { ticket: expect.any(String) as string, startMs: 0, endMs: 8000, volume: 0.88, fadeOutMs: 1400 } })
    await room.send(1, { kind: 'synth', synth: 'steps' })
    expect(await cue()).toMatchObject({ code: 'a1', file: { endMs: null } })
  })

  it('go back to the table when nobody confirms in time', async () => {
    const { messages, say } = await connectPhone(1)
    const started = Date.now()
    expect(await room.send(1, { kind: 'test' })).toEqual({ cueId: null })
    expect(Date.now() - started).toBeLessThan(1200)
    await vi.waitFor(() => expect(messages.at(-1)?.type).toBe('stop'))
    const late = messages.at(-1)!.id
    say({ type: 'ack', id: late })
    say({ type: 'ended', id: late })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(losses).toEqual([])
  })

  it('go back at once when every phone refuses, and are confirmed by the first that plays', async () => {
    const first = await connectPhone(1)
    const second = await connectPhone(1)
    const refused = room.send(1, { kind: 'test' })
    const { id } = await first.cue()
    first.say({ type: 'failed', id })
    second.say({ type: 'failed', id })
    expect(await refused).toEqual({ cueId: null })

    const confirmed = room.send(1, { kind: 'test' })
    await vi.waitFor(() => expect(first.messages.at(-1)!.id).not.toBe(id))
    const { id: next } = await first.cue()
    first.say({ type: 'failed', id: next })
    second.say({ type: 'ack', id: next })
    expect(await confirmed).toEqual({ cueId: next })
    expect(losses).toEqual([])
  })

  it('are lost once, when the last phone that played leaves before the end', async () => {
    const first = await connectPhone(1, { answer: 'ack' })
    const second = await connectPhone(1, { answer: 'ack' })
    const { cueId } = await room.send(1, { kind: 'synth', synth: 'abyss' }) as { cueId: string }
    await second.cue()
    first.socket.close()
    await vi.waitFor(() => expect(seatOf(1).connectedCount).toBe(1))
    expect(losses).toEqual([])
    second.say({ type: 'suspended' })
    await vi.waitFor(() => expect(losses).toEqual([{ investigatorId: 1, cueId }]))
    second.socket.close()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(losses).toHaveLength(1)
  })

  it('are told as playing from the first answer until the last end', async () => {
    const phone = await connectPhone(1)
    const isPlaying = () => seatOf(1).isPlaying
    const receipt = room.send(1, { kind: 'synth', synth: 'steps' })
    const cue = await phone.cue()
    expect(isPlaying()).toBe(false)
    phone.say({ type: 'ack', id: cue.id })
    await receipt
    expect(isPlaying()).toBe(true)
    expect(statuses.at(-1)!.seats.map((seat) => seat.isPlaying)).toEqual([true, false])
    phone.say({ type: 'ended', id: cue.id })
    await vi.waitFor(() => expect(isPlaying()).toBe(false))

    phone.messages.length = 0
    const second = room.send(1, { kind: 'synth', synth: 'steps' })
    phone.say({ type: 'ack', id: (await phone.cue()).id })
    await second
    expect(isPlaying()).toBe(true)
    room.stop(1)
    expect(statuses.at(-1)!.seats[0].isPlaying).toBe(false)
  })

  it('are not lost after they end, nor when the Keeper stops them', async () => {
    const { socket, messages, say } = await connectPhone(1, { answer: 'ack' })
    const ended = await room.send(1, { kind: 'test' })
    say({ type: 'ended', id: ended.cueId })
    const stopped = await room.send(1, { kind: 'test' })
    const kept = await room.send(1, { kind: 'test' })
    room.stop(1, stopped.cueId!)
    await vi.waitFor(() => expect(messages.at(-1)).toEqual({ type: 'stop', id: stopped.cueId }))
    room.stop(1)
    await vi.waitFor(() => expect(messages.at(-1)).toEqual({ type: 'stop', id: kept.cueId }))
    socket.close()
    await vi.waitFor(() => expect(seatOf(1).connectedCount).toBe(0))
    expect(losses).toEqual([])
  })
})

describe('files', () => {
  const media = (ticket: string, seat: number) => get(`/whisper-media/${ticket}`, { Authorization: `Bearer ${tokenOf(seat)}` })
  async function sendFile() {
    const phone = await connectPhone(1)
    const receipt: Promise<WhisperReceipt> = room.send(1, { kind: 'asset', assetId: 7 })
    const cue = await phone.cue()
    return { phone, receipt, cue, ticket: cue.file!.ticket }
  }

  it('go with a ticket that works once, and never tell the name nor the folder', async () => {
    const { phone, receipt, cue, ticket } = await sendFile()
    expect(cue.file).toEqual({
      ticket, startMs: 100, endMs: 900, volume: 0.5, playbackRate: 1, filterType: 'off', filterHz: 1000, filterQs: [], pan: 0, fadeInMs: 0, fadeOutMs: 0, room: 0, vintage: 0, trajectory: null
    })
    // Only a sting of the app has something else to play in its place
    expect(cue.code).toBeUndefined()
    expect(JSON.stringify(phone.messages) + Buffer.from(ticket.split('.')[0], 'base64url').toString()).not.toContain('Cellar')
    const { status, headers, body } = await media(ticket, 1)
    expect([status, body]).toEqual([200, 'sound of the file'])
    expect(headers).toMatchObject({ 'content-type': 'application/octet-stream', 'cache-control': 'no-store' })
    expect(JSON.stringify(headers)).not.toContain('Cellar')
    expect((await media(ticket, 1)).status).toBe(404)
    phone.say({ type: 'ack', id: cue.id })
    expect(await receipt).toEqual({ cueId: cue.id })
  })

  it('refuse a ticket of another seat, changed or expired', async () => {
    const { ticket } = await sendFile()
    const [content, signature] = ticket.split('.')
    const changed = Buffer.from(Buffer.from(content, 'base64url').toString().replace(',1,', ',2,')).toString('base64url')
    expect((await media(ticket, 2)).status).toBe(404)
    expect((await get(`/whisper-media/${ticket}`)).status).toBe(404)
    for (const other of [`${changed}.${signature}`, `${content}.${signature.slice(1)}`, `${content}.`, content, `${ticket}.x`]) {
      expect((await media(other, 1)).status).toBe(404)
    }
    time += 30_000
    expect((await media(ticket, 1)).status).toBe(404)
    time -= 1
    expect((await media(ticket, 1)).status).toBe(200)
  })

  it('take everything that the app does to the sound, with the draw already in the numbers', async () => {
    sounds.set(7, {
      filePath, startMs: 0, endMs: null, volume: 0.5,
      sound: {
        ...DEFAULT_ASSET_SOUND, pitch_semitones: 12, pitch_jitter_cents: 100, volume_jitter_db: 6, pan: 0.5, pan_jitter: 0.5, filter_type: 'bandpass', filter_hz: 1200,
        fade_in_ms: 50, fade_out_ms: 400, room_mix: 0.3, vintage: 0.6
      }
    })
    const phone = await connectPhone(1, { answer: 'ack' })
    const sent = async (draw: object, volume?: number) => {
      phone.messages.length = 0
      await room.send(1, { kind: 'asset', assetId: 7, draw: { pitch: 0, volume: 0, pan: 0, ...draw }, ...(volume !== undefined && { volume }) })
      return (await phone.cue()).file!
    }
    const high = await sent({ pitch: 1, volume: -1, pan: 1 })
    expect(high).toMatchObject({
      playbackRate: expect.closeTo(2 ** (13 / 12)), pan: 1, filterType: 'bandpass', filterHz: 1200, filterQs: [0.9, 0.9],
      fadeInMs: 50, fadeOutMs: 400, room: 0.3, vintage: 0.6, startMs: 0, endMs: null
    })
    // Twice for the filter, and a little less for the side
    expect(high.volume).toBeCloseTo(0.5 * 10 ** (-6 / 20) * 2 * 2 ** -0.25)
    expect((await sent({ pan: -1 })).pan).toBe(0)
    // The volume of a pool takes the place of the one of the library
    expect((await sent({ pan: -1 }, 0.2)).volume).toBeCloseTo(0.4)
  })

  it('move around the head of the player as at the table, with no name of the way', async () => {
    sounds.set(7, { filePath, startMs: 0, endMs: null, volume: 0.5, sound: { ...DEFAULT_ASSET_SOUND, pan: 0.5 } })
    const phone = await connectPhone(1, { answer: 'ack' })
    const sent = async (cue: Partial<Extract<WhisperCue, { kind: 'asset' }>>) => {
      phone.messages.length = 0
      await room.send(1, { kind: 'asset', assetId: 7, ...cue })
      return (await phone.cue()).file!
    }
    const motion = { spatial_path: 'pass_behind', spatial_depth: 0.7, spatial_speed: 1 } as const
    expect((await sent({})).trajectory).toBeNull()
    const moved = await sent({ motion })
    expect(moved.trajectory).toHaveLength(32)
    // From the side of the sound, behind the head. The two speakers have no say in the level
    expect(moved.trajectory!.every(({ z }) => z > 0)).toBe(true)
    expect(moved.trajectory![0].x).toBeGreaterThan(0)
    expect(moved.volume).toBe(0.5)
    expect(JSON.stringify(phone.messages)).not.toContain('behind')

    // A way of its own goes first, and the draw gives it a side
    sounds.set(7, { filePath, startMs: 0, endMs: null, volume: 0.5, sound: { ...DEFAULT_ASSET_SOUND, spatial_path: 'overhead' } })
    const left = await sent({ motion, draw: { pitch: 0, volume: 0, pan: -0.4 } })
    expect(left.trajectory![0].x).toBeLessThan(0)
    expect(left.trajectory!.every(({ y }) => y === 2)).toBe(true)
    // Its way ends where the table cuts a long file
    expect(left.endMs).toBe(30_000)

    phone.messages.length = 0
    await room.send(1, { kind: 'bout', bout: 'paranoia', seconds: 6, motion })
    expect((await phone.cue()).trajectory).toHaveLength(32)
  })

  it('of the app go with the burst that a phone plays when it cannot read them', async () => {
    const sting: WhisperCue = { kind: 'app_stinger', stingerId: 'phobia_02', seconds: 8, volume: 0.7, draw: { pitch: 1, volume: 1, pan: 1 } }
    const phone = await connectPhone(1, { answer: 'ack' })
    // This copy of the app came without the recordings
    await room.send(1, sting)
    const { code, seconds, file } = await phone.cue()
    expect([code, seconds, file]).toEqual(['b9', 8, undefined])

    sounds.set('phobia_02', { filePath, startMs: 0, endMs: null, volume: 1, sound: DEFAULT_ASSET_SOUND })
    phone.messages.length = 0
    await room.send(1, sting)
    const cue = await phone.cue()
    expect(cue).toMatchObject({ code: 'b9', seconds: 8, file: { volume: 0.7, playbackRate: 1, pan: 0 } })
    expect(JSON.stringify(phone.messages)).not.toContain('phobia')
    expect((await media(cue.file!.ticket, 1)).body).toBe('sound of the file')
    expect((await media(cue.file!.ticket, 1)).status).toBe(404)
  })

  it('end with the cue, with the seat and with the room', async () => {
    const { ticket, receipt } = await sendFile()
    room.stop(1)
    expect(await receipt).toEqual({ cueId: null, wasStopped: true })
    expect((await media(ticket, 1)).status).toBe(404)
    const next = await sendFile()
    room.renewSeat(1)
    expect((await media(next.ticket, 1)).status).toBe(404)
    expect(await next.receipt).toEqual({ cueId: null })
    const last = await sendFile()
    await room.open(6, room.status().port!)
    expect((await media(last.ticket, 1)).status).toBe(404)
  })

  it('stay at the table when they are not there, or are too big', async () => {
    const { messages } = await connectPhone(1)
    expect(await room.send(1, { kind: 'asset', assetId: 99 })).toEqual({ cueId: null })
    sounds.set(99, { filePath: join(folder, 'gone.ogg'), startMs: 0, endMs: null, volume: 1, sound: DEFAULT_ASSET_SOUND })
    expect(await room.send(1, { kind: 'asset', assetId: 99 })).toEqual({ cueId: null })
    const big = join(folder, 'big.wav')
    writeFileSync(big, Buffer.alloc(30 * 1024 * 1024 + 1))
    sounds.set(99, { filePath: big, startMs: 0, endMs: null, volume: 1, sound: DEFAULT_ASSET_SOUND })
    expect(await room.send(1, { kind: 'asset', assetId: 99 })).toEqual({ cueId: null })
    expect(messages.map(({ type }) => type)).toEqual(['name', 'sheet'])
  })
})

describe('seats', () => {
  it('renewed, close the old link and keep the routing', async () => {
    const token = tokenOf(1)
    const { closed } = await connectPhone(1, { answer: 'ack' })
    const other = await connectPhone(2)
    const { cueId } = await room.send(1, { kind: 'test' })
    room.setRouting(1, 'both')
    const { seats } = room.renewSeat(1)
    expect(seats[0]).toMatchObject({ connectedCount: 0, routingMode: 'both' })
    expect(tokenOf(1)).not.toBe(token)
    expect(await closed).toBe(4001)
    expect((await get(`/s/${token}`)).status).toBe(404)
    expect(losses).toEqual([{ investigatorId: 1, cueId }])
    expect(other.socket.readyState).toBe(WebSocket.OPEN)
  })

  it('follow who is in the investigation', async () => {
    const harvey = await connectPhone(1)
    const leaving = await connectPhone(2, { answer: 'ack' })
    await room.send(2, { kind: 'synth', synth: 'breath' })
    const kept = tokenOf(1)
    const lost = tokenOf(2)
    people = [{ id: 1, character_name: 'Harvey Jr.' }, { id: 3, character_name: 'New' }]
    room.syncSeats()
    expect(room.status().seats.map(({ investigatorId }) => investigatorId)).toEqual([1, 3])
    expect(tokenOf(1)).toBe(kept)
    await vi.waitFor(() => expect(harvey.messages.at(-1)).toEqual({ type: 'name', name: 'Harvey Jr.' }))
    expect(await leaving.closed).toBe(4001)
    expect((await get(`/s/${lost}`)).status).toBe(404)
    expect(losses).toEqual([])
  })

  it('refuse what is not from the page', async () => {
    const { say, closed } = await connectPhone(1)
    say({ type: 'cue' })
    expect(await closed).toBe(1008)
  })
})

describe('the page of the tome', () => {
  const sheet = (investigatorId: number, sanity: number): PhoneSheet => ({
    investigatorId, playerName: 'Ana', sanity, maxSanity: 99, mythos: 0, threshold: 'normal', phase: 'sane', insanity: null, bout: null, vital: null,
    isDead: false, canLose: true, canGain: true, canEdit: true, canWrite: true
  })
  const sheetsOf = (messages: Received[]) => messages.filter(({ type }) => type === 'sheet').map((message) => message.sheet?.sanity ?? null)

  it('gets only its own sheet, when it changes, and again when it comes back', async () => {
    const harvey = await connectPhone(1)
    expect(sheetsOf(harvey.messages)).toEqual([null])
    room.publishSheets([sheet(1, 60), sheet(2, 45)])
    room.publishSheets([sheet(1, 60), sheet(2, 44)])
    room.publishSheets([sheet(1, 57), sheet(2, 44)])
    await vi.waitFor(() => expect(sheetsOf(harvey.messages)).toEqual([null, 60, 57]))
    expect(harvey.messages.at(-1)!.sheet).not.toHaveProperty('investigatorId')
    expect(sheetsOf((await connectPhone(1)).messages)).toEqual([57])
    room.publishSheets([])
    await vi.waitFor(() => expect(sheetsOf(harvey.messages)).toEqual([null, 60, 57, null]))
  })

  it('keeps the last letter for the phone that comes later, until the link is another', async () => {
    expect(room.write(1, 'He is not your uncle')).toBe(false)
    const { messages } = await connectPhone(1)
    expect(messages.find(({ type }) => type === 'letter')?.text).toBe('He is not your uncle')
    expect((await connectPhone(2)).messages.some(({ type }) => type === 'letter')).toBe(false)
    expect(room.write(1, 'Run')).toBe(true)
    room.renewSeat(1)
    expect((await connectPhone(1)).messages.some(({ type }) => type === 'letter')).toBe(false)
  })

  it('takes one act at a time to the app, and brings the answer to who asked', async () => {
    const harvey = await connectPhone(1)
    const other = await connectPhone(1)
    harvey.say({ type: 'act', id: 'x', act: { kind: 'sanity', change: -3 } })
    harvey.say({ type: 'act', id: 'y', act: { kind: 'sanity', change: -3 } })
    await vi.waitFor(() => expect(harvey.messages.at(-1)).toEqual({ type: 'answer', id: 'y', isAccepted: false }))
    expect(acts).toEqual([{ investigatorId: 1, actId: 'x', act: { kind: 'sanity', change: -3 } }])
    room.answer(1, 'x', true)
    room.answer(1, 'x', true)
    await vi.waitFor(() => expect(harvey.messages.filter(({ id }) => id === 'x')).toEqual([{ type: 'answer', id: 'x', isAccepted: true }]))
    expect(other.messages.some(({ type }) => type === 'answer')).toBe(false)
  })
})
