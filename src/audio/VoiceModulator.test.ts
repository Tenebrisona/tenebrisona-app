import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeAnalyser, FakeExternalSource, FakeSource, levelBetween, pathsBetween } from './testing/fake-audio-context'

class FakeTrack extends EventTarget {
  isLive = true
  readonly listeners = new Set<unknown>()
  stop(): void {
    this.isLive = false
  }
  override addEventListener(type: string, listener: EventListener, options?: AddEventListenerOptions): void {
    super.addEventListener(type, listener, options)
    this.listeners.add(listener)
    options?.signal?.addEventListener('abort', () => this.listeners.delete(listener))
  }
}

let audio: LoadedAudio
let voice: typeof import('./VoiceModulator').VoiceModulator
/** One for each time the microphone was opened. */
let tracks: FakeTrack[]
/** Settles the last request for the microphone. */
let answer: { allow: () => void; deny: () => void }

beforeEach(async () => {
  audio = await loadAudio()
  voice = (await import('./VoiceModulator')).VoiceModulator
  tracks = []
  const getUserMedia = () =>
    new Promise((resolve, reject) => {
      answer = {
        allow: () => {
          const track = new FakeTrack()
          tracks.push(track)
          resolve({ getTracks: () => [track] })
        },
        deny: () => reject(new DOMException('Permission denied', 'NotAllowedError'))
      }
    })
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  unloadAudio()
  vi.restoreAllMocks()
})

const mic = () => voice.getState().mic
const live = () => tracks.filter((track) => track.isLive).length
async function open(): Promise<void> {
  const start = voice.start()
  await settle()
  answer.allow()
  await start
}
function expectClosed(): void {
  audio.advance(0.1)
  expect(live()).toBe(0)
  expect(audio.playingOn('voiceBus')).toEqual([])
}

it('opens the microphone once, however many times it is asked', async () => {
  const first = voice.start()
  const second = voice.start()
  expect(mic()).toBe('starting')
  await settle()
  answer.allow()
  await Promise.all([first, second])
  await voice.start()
  expect(mic()).toBe('on')
  expect(tracks).toHaveLength(1)
})

it('releases the microphone and every source when it stops', async () => {
  await open()
  expect(audio.playingOn('voiceBus').length).toBeGreaterThan(0)
  voice.stop()
  expect(mic()).toBe('off')
  expectClosed()
})

it('leaves no listener on a closed microphone, because it would keep the voice chain in memory', async () => {
  await open()
  expect(tracks[0].listeners.size).toBe(1)
  voice.stop()
  expect(tracks[0].listeners.size).toBe(0)
})

it('keeps the microphone connected until the fade is over', async () => {
  await open()
  audio.advance(1)
  const source = audio.ctx.nodes.find((node) => node instanceof FakeExternalSource)!
  const isConnected = () => pathsBetween(source, audio.bus.voiceBus).length > 0
  // The output of the chain: inside it, the volumes are moved by other nodes
  const output = pathsBetween(source, audio.bus.voiceBus)[0].at(-2)!
  const volume = () => levelBetween(output, audio.bus.voiceBus)
  expect(volume()).toBeCloseTo(1)
  voice.stop()
  audio.advance(0.025)
  expect(live()).toBe(1)
  expect(isConnected()).toBe(true)
  expect(volume()).toBeLessThan(0.1)
  expectClosed()
  expect(source.outputs.size).toBe(0)
})

it('closes the microphone even if the audio clock is stopped', async () => {
  await open()
  voice.stop()
  vi.advanceTimersByTime(100)
  expect(live()).toBe(0)
})

it('closes the microphone at once if the fade fails', async () => {
  await open()
  vi.spyOn(FakeSource.prototype, 'stop').mockImplementation(() => {
    throw new Error('broken')
  })
  voice.stop()
  expect(mic()).toBe('off')
  expect(live()).toBe(0)
  expect(audio.playingOn('voiceBus')).toEqual([])
})

it('closes only the old capture when it is opened again during the fade', async () => {
  await open()
  voice.stop()
  await open()
  expect(tracks.map((track) => track.isLive)).toEqual([true, true])
  audio.advance(0.1)
  expect(tracks.map((track) => track.isLive)).toEqual([false, true])
  expect(mic()).toBe('on')
  expect(audio.playingOn('voiceBus').length).toBeGreaterThan(0)
  voice.stop()
  expectClosed()
})

it('does not leave the microphone open when it is stopped while the system asks for permission', async () => {
  const start = voice.start()
  await settle()
  voice.stop()
  answer.allow()
  await start
  expect(mic()).toBe('off')
  expect(tracks).toHaveLength(1)
  expectClosed()
})

it('keeps only the second capture when it is stopped and started during the first request', async () => {
  const first = voice.start()
  await settle()
  const allowFirst = answer.allow
  voice.stop()
  const second = voice.start()
  await settle()
  answer.allow()
  await second
  allowFirst()
  await first
  expect(mic()).toBe('on')
  expect(live()).toBe(1)
  voice.stop()
  expectClosed()
})

it('keeps the volume of the voice from one capture to the next, and changes it while it is open', async () => {
  const heard = () => {
    const source = audio.ctx.nodes.filter((node) => node instanceof FakeExternalSource).at(-1)!
    return levelBetween(source, audio.bus.voiceBus)
  }
  await open()
  audio.advance(1)
  const normal = heard()
  voice.setVolume(2)
  audio.advance(1)
  expect(heard()).toBeCloseTo(normal * 2)
  voice.stop()
  await open()
  audio.advance(1)
  expect(heard()).toBeCloseTo(normal * 2)
})

it('measures the microphone before the transformation, and nothing when it is closed', async () => {
  expect(voice.readInputDb()).toBe(-Infinity)
  await open()
  expect(voice.readInputDb()).toBe(-Infinity)
  const meter = audio.ctx.nodes.find((node) => node instanceof FakeAnalyser) as FakeAnalyser
  meter.heard = 0.01
  expect(voice.readInputDb()).toBeCloseTo(-40)
  voice.stop()
  expect(voice.readInputDb()).toBe(-Infinity)
})

it('shows a refusal, and works when it is tried again', async () => {
  const start = voice.start()
  await settle()
  answer.deny()
  await start
  expect(mic()).toBe('failed')
  await open()
  expect(mic()).toBe('on')
})

it('shows that the microphone was unplugged, and ignores the track of an old capture', async () => {
  await open()
  voice.stop()
  await open()
  tracks[0].dispatchEvent(new Event('ended'))
  expect(mic()).toBe('on')
  tracks[1].dispatchEvent(new Event('ended'))
  expect(mic()).toBe('failed')
  expectClosed()
})
