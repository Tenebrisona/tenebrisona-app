import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import {
  FakeAnalyser, FakeBuffer, FakeBufferSource, FakeExternalSource, FakeNode, FakeSource, levelBetween, pathsBetween
} from './testing/fake-audio-context'
import { newVoice, toVoice } from './voice-presets'
import type { CustomVoicePreset } from '../shared/voice-presets'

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
/** What was asked to the system each time. */
let asked: MediaTrackConstraints[]
/** Settles the last request for the microphone. */
let answer: { allow: () => void; deny: (name?: string) => void }

beforeEach(async () => {
  audio = await loadAudio()
  voice = (await import('./VoiceModulator')).VoiceModulator
  tracks = []
  asked = []
  const getUserMedia = ({ audio }: { audio: MediaTrackConstraints }) =>
    new Promise((resolve, reject) => {
      asked.push(audio)
      answer = {
        allow: () => {
          const track = new FakeTrack()
          tracks.push(track)
          resolve({ getTracks: () => [track] })
        },
        deny: (name = 'NotAllowedError') => reject(new DOMException('No microphone', name))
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
  expect(audio.playingOn('liveVoiceInput')).toEqual([])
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
  expect(audio.playingOn('liveVoiceInput').length).toBeGreaterThan(0)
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
  const isConnected = () => pathsBetween(source, audio.bus.liveVoiceInput).length > 0
  // The output of the chain: inside it, the volumes are moved by other nodes
  const output = pathsBetween(source, audio.bus.liveVoiceInput)[0].at(-2)!
  const volume = () => levelBetween(output, audio.bus.liveVoiceInput)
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
  expect(audio.playingOn('liveVoiceInput')).toEqual([])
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
  expect(audio.playingOn('liveVoiceInput').length).toBeGreaterThan(0)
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
    return levelBetween(source, audio.bus.liveVoiceInput)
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

describe('the chosen microphone', () => {
  let store: typeof import('./audio-devices.store').useAudioDevicesStore
  beforeEach(async () => {
    store = (await import('./audio-devices.store')).useAudioDevicesStore
  })
  const isLost = () => store.getState().isMicLost

  it('asks for exactly it, and for none in particular without a choice', async () => {
    await open()
    expect(asked[0]).not.toHaveProperty('deviceId')
    voice.stop()
    store.setState({ micDeviceId: 'blue', isMicLost: true })
    await open()
    expect(asked[1]).toMatchObject({ deviceId: { exact: 'blue' }, echoCancellation: false })
    expect(isLost()).toBe(false)
  })

  it.each(['OverconstrainedError', 'NotFoundError'])('gives its place to the default after %s, and says so', async (name) => {
    store.setState({ micDeviceId: 'blue' })
    const start = voice.start()
    await settle()
    answer.deny(name)
    await settle()
    answer.allow()
    await start
    expect(mic()).toBe('on')
    expect(asked).toHaveLength(2)
    expect(asked[1]).not.toHaveProperty('deviceId')
    expect(isLost()).toBe(true)
    expect(store.getState().micDeviceId).toBe('blue')
  })

  it('does not try another one after a refusal, nor after it was stopped', async () => {
    store.setState({ micDeviceId: 'blue' })
    const refused = voice.start()
    await settle()
    answer.deny()
    await refused
    expect(mic()).toBe('failed')
    const stopped = voice.start()
    await settle()
    voice.stop()
    answer.deny('NotFoundError')
    await stopped
    expect(mic()).toBe('off')
    expect(asked).toHaveLength(2)
    expect(isLost()).toBe(false)
  })

  it('changes only the next time it opens', async () => {
    await open()
    store.setState({ micDeviceId: 'blue' })
    await settle()
    expect(asked).toHaveLength(1)
    expect(mic()).toBe('on')
    voice.stop()
    await open()
    expect(asked[1]).toMatchObject({ deviceId: { exact: 'blue' } })
  })
})

describe('the take of the studio', () => {
  const RATE = 8000
  let recorders: FakeRecorder[]

  class FakeRecorder {
    static isTypeSupported = () => true
    state = 'inactive'
    ondataavailable: ((event: { data: Blob }) => void) | null = null
    onstop: (() => void) | null = null
    constructor() {
      recorders.push(this)
    }
    start(): void {
      this.state = 'recording'
    }
    stop(): void {
      this.state = 'inactive'
      this.ondataavailable?.({ data: new Blob(['sound']) })
      this.onstop?.()
    }
  }

  beforeEach(() => {
    recorders = []
    vi.stubGlobal('MediaRecorder', FakeRecorder)
    setHeard(0.1)
  })

  function setHeard(level: number): void {
    const buffer = new FakeBuffer({ length: 6 * RATE, sampleRate: RATE })
    buffer.getChannelData(0).fill(level)
    Object.assign(audio.ctx, { decodeAudioData: async () => buffer })
  }
  const take = () => voice.getState().take
  /** Reading a Blob takes a real turn of the event loop. */
  const read = () => vi.waitFor(() => expect(take()).not.toBe('preparing'))
  async function record(): Promise<void> {
    void voice.recordTake()
    await settle()
    answer.allow()
    await settle()
  }
  /** What the microphone or the recording can move, by any cable. */
  const reach = (from: object): Set<unknown> => {
    const seen = new Set<unknown>([from])
    for (const node of seen) if (node instanceof FakeNode) node.outputs.forEach((next) => seen.add(next))
    return seen
  }
  /** The first node of the ducking that hears the microphone. */
  async function duckingInput(): Promise<unknown> {
    const { VoiceDucking } = await import('./VoiceDucking')
    return (VoiceDucking as unknown as { sidechain: { microphone: unknown } }).sidechain.microphone
  }

  it('records without a sound, closes the microphone after five seconds and only then repeats', async () => {
    await record()
    expect(take()).toBe('recording')
    expect(live()).toBe(1)
    expect(audio.playingOn('voiceBus')).toEqual([])
    audio.advance(4.9)
    expect(take()).toBe('recording')
    audio.advance(0.2)
    await settle()
    expect(live()).toBe(0)
    expect(mic()).toBe('off')
    await read()
    expect(take()).toBe('playing')
    expect(live()).toBe(0)
    expect(tracks).toHaveLength(1)
    const loop = audio.playingOn('voiceBus').find((source) => source instanceof FakeBufferSource && source.buffer?.duration === 5)
    expect(audio.playingOn('liveVoiceInput')).toEqual([])
    expect(loop).toMatchObject({ loop: true })
  })

  it('never reaches the ducking, neither while it records nor while it repeats', async () => {
    const ducking = await duckingInput()
    await open()
    expect(reach(audio.ctx.nodes.filter((node) => node instanceof FakeExternalSource).at(-1)!).has(ducking)).toBe(true)
    voice.stop()
    audio.advance(0.2)
    await record()
    expect(reach(audio.ctx.nodes.filter((node) => node instanceof FakeExternalSource).at(-1)!).has(ducking)).toBe(false)
    voice.finishTake()
    await settle()
    await read()
    const loop = audio.ctx.nodes.filter((node) => node instanceof FakeBufferSource).at(-1)!
    for (const source of audio.playingOn('voiceBus')) expect(reach(source).has(ducking)).toBe(false)
    expect(reach(loop).has(ducking)).toBe(false)
  })

  it('stops, repeats again, and leaves nothing playing when it is discarded', async () => {
    await record()
    voice.finishTake()
    await settle()
    await read()
    voice.stopTake()
    expect(take()).toBe('stopped')
    audio.advance(0.1)
    expect(audio.playingOn('voiceBus')).toEqual([])
    voice.playTake()
    expect(take()).toBe('playing')
    voice.discardTake()
    audio.advance(0.1)
    expect(audio.playingOn('voiceBus')).toEqual([])
    voice.playTake()
    expect(take()).toBe('none')
  })

  it('goes from the modulated voice to the clean one in the same turn of the recording', async () => {
    voice.applyPreset('radio-1920')
    await record()
    voice.finishTake()
    await settle()
    await read()
    const loops = () => audio.playingOn('voiceBus').filter((source) => source instanceof FakeBufferSource && source.buffer?.duration === 5)
    const [loop] = loops()
    // Only the radio has a record
    const record78 = () => {
      const source = audio.playingOn('voiceBus').find((source) => source instanceof FakeBufferSource && Math.abs(source.buffer!.duration - 180 / 78) < 0.01)!
      return levelBetween(source, audio.bus.voiceBus)
    }
    const spy = vi.spyOn(FakeSource.prototype, 'start')
    voice.setTakeClean(true)
    audio.advance(0.2)
    expect(voice.getState()).toMatchObject({ take: 'playing', isTakeClean: true, preset: { id: 'radio-1920' } })
    expect(record78()).toBe(0)
    voice.setTakeClean(false)
    audio.advance(0.2)
    expect(loops()).toEqual([loop])
    expect(spy).not.toHaveBeenCalled()
  })

  it('compares only the recording: the microphone stays modulated, and a new recording starts modulated', async () => {
    const heard = () => (voice as unknown as { heard: { id: string } }).heard.id
    await record()
    voice.finishTake()
    await settle()
    await read()
    voice.setTakeClean(true)
    expect(heard()).toBe('clean')
    await open()
    expect(heard()).toBe('deep-one')
    voice.stop()
    await record()
    expect(voice.getState().isTakeClean).toBe(false)
  })

  it('closes the microphone and forgets the sound when the studio is left in the middle', async () => {
    await record()
    voice.stop()
    voice.discardTake()
    await settle()
    expect(take()).toBe('none')
    expectClosed()
    expect(recorders[0].state).toBe('inactive')
    voice.playTake()
    expect(audio.playingOn('voiceBus')).toEqual([])
  })

  it('does not begin to repeat after it was discarded while it was being read', async () => {
    let decode: (buffer: FakeBuffer) => void = () => {}
    const decodeAudioData = vi.fn(() => new Promise<FakeBuffer>((resolve) => { decode = resolve }))
    Object.assign(audio.ctx, { decodeAudioData })
    await record()
    voice.finishTake()
    await vi.waitFor(() => expect(decodeAudioData).toHaveBeenCalled())
    expect(take()).toBe('preparing')
    voice.discardTake()
    const heard = new FakeBuffer({ length: RATE, sampleRate: RATE })
    heard.getChannelData(0).fill(0.1)
    decode(heard)
    await settle()
    expect(take()).toBe('none')
    expect(audio.playingOn('voiceBus')).toEqual([])
  })

  it('waits, ready, when the microphone is opened while it is being read', async () => {
    let decode: (buffer: FakeBuffer) => void = () => {}
    const decodeAudioData = vi.fn(() => new Promise<FakeBuffer>((resolve) => { decode = resolve }))
    Object.assign(audio.ctx, { decodeAudioData })
    await record()
    voice.finishTake()
    await vi.waitFor(() => expect(decodeAudioData).toHaveBeenCalled())
    await open()
    const heard = new FakeBuffer({ length: RATE, sampleRate: RATE })
    heard.getChannelData(0).fill(0.1)
    decode(heard)
    await settle()
    expect(voice.getState()).toMatchObject({ mic: 'on', take: 'stopped' })
    voice.stop()
    voice.playTake()
    expect(take()).toBe('playing')
  })

  it('is discarded for good even if it cannot be read', async () => {
    let fail: (error: Error) => void = () => {}
    const decodeAudioData = vi.fn(() => new Promise<FakeBuffer>((_resolve, reject) => { fail = reject }))
    Object.assign(audio.ctx, { decodeAudioData })
    await record()
    voice.finishTake()
    await vi.waitFor(() => expect(decodeAudioData).toHaveBeenCalled())
    voice.discardTake()
    fail(new Error('broken'))
    await settle()
    expect(take()).toBe('none')
  })

  it('is never heard together with the microphone', async () => {
    await record()
    voice.finishTake()
    await settle()
    await read()
    await open()
    expect(take()).toBe('stopped')
    expect(mic()).toBe('on')
    voice.playTake()
    expect(take()).toBe('stopped')
  })

  it('says when nothing was heard, and when the microphone is refused or unplugged', async () => {
    setHeard(0)
    await record()
    voice.finishTake()
    await settle()
    await read()
    expect(take()).toBe('silent')

    await record()
    tracks.at(-1)!.dispatchEvent(new Event('ended'))
    expect(voice.getState()).toMatchObject({ mic: 'failed', take: 'none' })
    expectClosed()

    const refused = voice.recordTake()
    await settle()
    answer.deny()
    await refused
    expect(voice.getState()).toMatchObject({ mic: 'failed', take: 'none' })
  })
})

describe('the voices of the Keeper', () => {
  const saved = (id: number, change: object = {}) => ({ ...newVoice([]), id, is_builtin: 0, created_at: '', updated_at: '', ...change }) as CustomVoicePreset

  it('goes back to a native voice when the one in use is gone, with the microphone open', async () => {
    voice.setCustomVoices([saved(1), saved(2)])
    voice.applyPreset('custom-2')
    await open()
    voice.setCustomVoices([saved(1)])
    expect(voice.getState()).toMatchObject({ mic: 'on', preset: { id: 'deep-one' }, current: { id: 'deep-one' } })
    voice.applyPreset('custom-2')
    expect(voice.getState().preset.id).toBe('deep-one')
  })

  it('follows a change of the one in use, and keeps the knobs when nothing changed', () => {
    voice.setCustomVoices([saved(1)])
    voice.applyPreset('custom-1')
    voice.setKnob('pitch_semitones', -5)
    voice.setCustomVoices([saved(1)])
    expect(voice.getState().current.params.pitchShift).toBe(-5)
    voice.setCustomVoices([saved(1, { name: 'Coisa', pitch_semitones: 2 })])
    expect(voice.getState().current).toMatchObject({ name: 'Coisa', params: { pitchShift: 2 } })
  })

  it('tries a voice in the studio without changing the one of the session', async () => {
    await open()
    voice.applyPreset('cultist')
    voice.audit(toVoice('custom-1', saved(1)))
    expect(voice.getState().preset.id).toBe('cultist')
    voice.audit(null)
    expect(voice.getState().current.id).toBe('cultist')
  })
})
