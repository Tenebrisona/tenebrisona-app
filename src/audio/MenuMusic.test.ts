import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeAnalyser, FakeBuffer, FakeBufferSource, FakeGain, levelBetween } from './testing/fake-audio-context'
import { MENU_MUSIC_URL } from '../shared/local-audio'

const DURATION = 20
const CROSSFADE = 2

let audio: LoadedAudio
let music: typeof import('./MenuMusic').MenuMusic
let gestures: EventTarget
const hasMenuMusic = vi.fn<() => Promise<boolean>>()
const request = vi.fn<(url: string) => Promise<object>>()
const decode = vi.fn<() => Promise<FakeBuffer>>()
const logged = vi.spyOn(console, 'error')

const newBuffer = () => new FakeBuffer({ length: DURATION * audio.ctx.sampleRate, sampleRate: audio.ctx.sampleRate })

beforeEach(async () => {
  audio = await loadAudio()
  gestures = new EventTarget()
  hasMenuMusic.mockReset().mockResolvedValue(true)
  request.mockReset().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })
  decode.mockReset().mockImplementation(async () => newBuffer())
  logged.mockReset()
  vi.stubGlobal('window', Object.assign(gestures, { api: { hasMenuMusic } }))
  vi.stubGlobal('fetch', request)
  Object.assign(audio.ctx, { decodeAudioData: decode })
  music = (await import('./MenuMusic')).MenuMusic
})
afterEach(unloadAudio)

const sources = () => [...audio.ctx.sources].filter((node) => node instanceof FakeBufferSource)
const connected = () =>
  audio.ctx.nodes.filter((node) => (node instanceof FakeBufferSource || node instanceof FakeGain) && node.outputs.size > 0).length
const master = () => audio.bus.masterOutput
/** The gain of each source that is under way, without the ones scheduled ahead. */
const levels = () =>
  sources()
    .filter(({ startedAt, endsAt }) => startedAt! <= audio.ctx.currentTime && endsAt > audio.ctx.currentTime)
    .map((source) => levelBetween(source, master()))
const loudness = () => Math.hypot(...levels())

async function play() {
  music.setWanted(true)
  await settle()
}

it('asks for the file only when it is to play, and plays outside the buses', async () => {
  await settle()
  expect(hasMenuMusic).not.toHaveBeenCalled()
  await play()
  expect(request).toHaveBeenCalledExactlyOnceWith(MENU_MUSIC_URL)
  expect(music.getStatus()).toBe('playing')
  for (const bus of ['ambientBus', 'sfxBus', 'voiceBus', 'madnessBus'] as const) expect(audio.playingOn(bus)).toEqual([])
  expect(levels()).toEqual([0])
  audio.advance(0.75)
  expect(loudness()).toBeCloseTo(0.5)
  audio.advance(0.75)
  expect(loudness()).toBeCloseTo(1)
})

it('is unavailable without the file, with no request and nothing in the console', async () => {
  hasMenuMusic.mockResolvedValue(false)
  const listener = vi.fn()
  music.subscribe(listener)
  await play()
  expect(music.getStatus()).toBe('unavailable')
  expect(listener).toHaveBeenCalledOnce()
  expect(request).not.toHaveBeenCalled()
  expect(logged).not.toHaveBeenCalled()
  expect(sources()).toEqual([])
})

it.each([
  ['the answer', () => hasMenuMusic.mockRejectedValue(new Error('gone'))],
  ['the request', () => request.mockResolvedValue({ ok: false, status: 404 })],
  ['the decoder', () => decode.mockRejectedValue(new Error('not audio'))]
])('is unavailable when %s fails, and tries again the next time', async (_, fail) => {
  fail()
  await play()
  expect(music.getStatus()).toBe('unavailable')
  expect(logged).toHaveBeenCalledOnce()
  music.setWanted(false)
  hasMenuMusic.mockResolvedValue(true)
  request.mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) })
  decode.mockImplementation(async () => newBuffer())
  await play()
  expect(music.getStatus()).toBe('playing')
})

it('joins the passes with equal power, for hours', async () => {
  await play()
  audio.advance(1.5)
  let joints = 0
  for (let i = 0; i < 1500; i++) {
    audio.advance(0.1)
    const now = levels()
    if (now.length === 2) joints++
    expect(now.length).toBeLessThanOrEqual(2)
    expect(loudness()).toBeGreaterThan(0.999)
    expect(loudness()).toBeLessThan(1.001)
  }
  // 150 s are 8 joints of 2 s
  expect(joints).toBeGreaterThan(140)
  expect(sources()).toHaveLength(2)
  const before = connected()
  audio.advance(10 * (DURATION - CROSSFADE))
  expect(connected()).toBe(before)
})

it('schedules a joint long before it, with no timer', async () => {
  await play()
  for (let i = 0; i < 4; i++) {
    const [first, next] = sources().sort((a, b) => a.startedAt! - b.startedAt!)
    expect(next.startedAt).toBeCloseTo(first.endsAt - CROSSFADE)
    // Only the clock of the audio moves, as in a hidden window
    while (!first.hasEnded) audio.ctx.advance(0.1)
  }
})

it('fades out, leaves nothing connected and continues from there', async () => {
  const idle = connected()
  await play()
  audio.advance(5)
  music.setWanted(false)
  expect(music.getStatus()).toBe('silent')
  audio.advance(0.6)
  expect(loudness()).toBeCloseTo(0.5)
  audio.advance(0.7)
  expect(sources()).toEqual([])
  expect(connected()).toBe(idle)

  const start = vi.spyOn(FakeBufferSource.prototype, 'start')
  await play()
  expect(start.mock.calls[0][1]).toBeCloseTo(6.2)
  start.mockRestore()
})

it('continues inside the loop when it stops during a joint', async () => {
  await play()
  audio.advance(DURATION - 1)
  music.setWanted(false)
  audio.advance(2)
  const start = vi.spyOn(FakeBufferSource.prototype, 'start')
  await play()
  // 1 s into the joint, and 1.2 s of fade
  expect(start.mock.calls[0][1]).toBeCloseTo(2.2)
  start.mockRestore()
})

it('takes back a fade-out without a jump or a second source', async () => {
  await play()
  audio.advance(3)
  music.setWanted(false)
  audio.advance(0.6)
  const before = loudness()
  music.setWanted(true)
  expect(levels()).toHaveLength(1)
  let last = before
  for (let i = 0; i < 60; i++) {
    audio.advance(0.025)
    expect(loudness() - last).toBeGreaterThanOrEqual(-1e-6)
    expect(loudness() - last).toBeLessThan(0.03)
    last = loudness()
  }
  expect(last).toBeCloseTo(1)
  audio.advance(DURATION * 3)
  expect(loudness()).toBeCloseTo(1)
  expect(decode).toHaveBeenCalledOnce()
})

it('leaves no orphan after many changes, at any moment of the loop', async () => {
  const idle = connected()
  await play()
  let isWanted = true
  for (let i = 0; i < 400; i++) {
    isWanted = !isWanted
    music.setWanted(isWanted)
    if (i % 3 === 0) await settle()
    audio.advance((i * 0.37) % 1.9)
    expect(sources().length).toBeLessThanOrEqual(2)
    expect(loudness()).toBeLessThan(1.001)
  }
  music.setWanted(false)
  await settle()
  audio.advance(2)
  expect(sources()).toEqual([])
  expect(connected()).toBe(idle)
})

it('stops for good when it is stopped while it loads', async () => {
  let finish: (buffer: FakeBuffer) => void = () => {}
  decode.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
  await play()
  music.setWanted(false)
  finish(newBuffer())
  await settle()
  expect(sources()).toEqual([])
  expect(music.getStatus()).toBe('silent')
})

it('shares one load among fast changes, and starts once', async () => {
  let finish: (buffer: FakeBuffer) => void = () => {}
  decode.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
  await play()
  for (let i = 0; i < 5; i++) {
    music.setWanted(false)
    await play()
  }
  finish(newBuffer())
  await settle()
  expect(decode).toHaveBeenCalledOnce()
  expect(levels()).toHaveLength(1)
})

it('keeps the decoded file for a moment only', async () => {
  await play()
  audio.advance(2)
  music.setWanted(false)
  audio.advance(4)
  await play()
  // The release of the first stop must not reach this start
  audio.advance(10)
  expect(decode).toHaveBeenCalledOnce()
  expect(loudness()).toBeCloseTo(1)
  music.setWanted(false)
  audio.advance(7)
  await play()
  expect(decode).toHaveBeenCalledTimes(2)
})

it.each(['pointerdown', 'keydown'])('waits for the first %s, and then rises from silence', async (gesture) => {
  audio.ctx.state = 'suspended'
  audio.ctx.isBlocked = true
  const removed = vi.spyOn(audio.AudioEngine, 'resume')
  await play()
  expect(sources()).toEqual([])
  expect(music.getStatus()).toBe('silent')
  audio.ctx.isBlocked = false
  gestures.dispatchEvent(new Event(gesture))
  await settle()
  expect(levels()).toEqual([0])
  expect(music.getStatus()).toBe('playing')
  const calls = removed.mock.calls.length
  gestures.dispatchEvent(new Event('pointerdown'))
  gestures.dispatchEvent(new Event('keydown'))
  expect(removed).toHaveBeenCalledTimes(calls)
})

it('forgets the gesture when it is stopped before it', async () => {
  audio.ctx.state = 'suspended'
  audio.ctx.isBlocked = true
  await play()
  music.setWanted(false)
  await settle()
  audio.ctx.isBlocked = false
  gestures.dispatchEvent(new Event('pointerdown'))
  await settle()
  expect(audio.ctx.state).toBe('suspended')
  expect(sources()).toEqual([])
})

it('changes its own volume with a ramp, and leaves the others alone', async () => {
  music.setVolume(0.4)
  await play()
  audio.advance(1.5)
  expect(loudness()).toBeCloseTo(0.4)
  music.setVolume(0.8)
  expect(loudness()).toBeCloseTo(0.4)
  audio.advance(0.025)
  expect(loudness()).toBeCloseTo(0.6)
  audio.advance(0.1)
  expect(loudness()).toBeCloseTo(0.8)
  expect(audio.level('ambientBus')).toBe(1)
  expect((master() as FakeGain).gain.value).toBe(1)
})

it('tells how loud it is, whatever its volume, and nothing when it is quiet', async () => {
  expect(music.getLevel()).toBe(0)
  music.setVolume(0.1)
  await play()
  const meter = audio.ctx.nodes.find((node) => node instanceof FakeAnalyser && node.outputs.size === 0) as FakeAnalyser
  meter.heard = 0.11
  expect(music.getLevel()).toBeCloseTo(0.5)
  meter.heard = 1
  expect(music.getLevel()).toBe(1)
  music.setWanted(false)
  audio.advance(5)
  expect(music.getLevel()).toBe(0)
})
