import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'

class FakeTrack extends EventTarget {
  isLive = true
  stop(): void {
    this.isLive = false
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
