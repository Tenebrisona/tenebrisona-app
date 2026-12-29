import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeBuffer, FakeBufferSource, FakeDelay, levelBetween } from './testing/fake-audio-context'
import { FakeLibrary } from './testing/fake-media'
import { levelsOf } from './clip-levels'
import { slotOf } from './native-sound-slots'
import { nativeRecordingUrl } from '../shared/local-audio'
import { defaultNativeSound, NATIVE_SOUND_IDS } from '../shared/native-sounds'
import type { NativeSoundConfig, NativeSoundId, NativeSoundUpdate } from '../shared/native-sounds'
import type { RecordingId } from '../shared/native-recordings'
import type { ChaseStyle } from '../shared/types/chase.types'
import type { Asset } from '../shared/types/investigation.types'
import type { BusName } from './AudioEngine'
import type { SessionSoundState } from './SessionAudio'
import { NEW_ASSET } from '../shared/testing/new-asset'

const CALM: SessionSoundState = {
  threshold: 'normal', isScarred: false, bouts: new Map(), silentBouts: new Set(), level: 1, isVacuum: false, isPushing: false, lastPush: null
}

let audio: LoadedAudio
let library: FakeLibrary
let native: typeof import('./NativeSounds').NativeSounds
let session: typeof import('./SessionAudio').SessionAudio
let configs: Map<NativeSoundId, NativeSoundConfig>
let assets: Asset[]

beforeEach(async () => {
  audio = await loadAudio()
  library = new FakeLibrary(audio.ctx)
  native = (await import('./NativeSounds')).NativeSounds
  session = (await import('./SessionAudio')).SessionAudio
  configs = new Map(NATIVE_SOUND_IDS.map((id) => [id, defaultNativeSound(id)]))
  assets = []
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  unloadAudio()
})

const send = () => native.configure([...configs.values()], assets)
async function change(id: NativeSoundId, { dsp_params, ...data }: NativeSoundUpdate): Promise<void> {
  const old = configs.get(id)!
  configs.set(id, { ...old, ...data, dsp_params: { ...old.dsp_params, ...dsp_params } })
  send()
  await settle()
}
function addFile(id: number, duration: number, data: Partial<Asset> = {}): void {
  library.files.set(id, { duration })
  assets = [...assets, { ...NEW_ASSET, id, type: 'sfx', title: `File ${id}`, file_path: `${id}.wav`, ...data }]
}
const useFile = (slot: NativeSoundId, id: number) => change(slot, { mode: 'custom', custom_asset_id: id, enabled: true })

/** The noise of the synthesizers lasts 3 s, and every file here is longer. */
const isFile = (source: unknown): source is FakeBufferSource => source instanceof FakeBufferSource && (source.buffer?.duration ?? 0) > 3.5
const files = (bus: BusName) => audio.playingOn(bus).filter(isFile)
const synths = (bus: BusName) => audio.playingOn(bus).filter((source) => !isFile(source))

describe('the encounter with a file', () => {
  beforeEach(async () => {
    addFile(1, 20)
    await useFile('mythos.level2_drone', 1)
    session.enter(CALM)
  })

  it('loops the file instead of the synthesizer, and leaves nothing after the echo', () => {
    session.apply({ ...CALM, level: 2 })
    audio.advance(60)
    expect(files('sfxBus')).toHaveLength(1)
    expect(files('sfxBus')[0].loop).toBe(true)
    expect(synths('sfxBus')).toEqual([])
    session.apply(CALM)
    audio.advance(2.8)
    expect(files('sfxBus')).toHaveLength(1)
    audio.advance(0.4)
    expect(audio.playingOn('sfxBus')).toEqual([])
  })

  it('plays the introduction of the file once, and then repeats the rest', async () => {
    session.apply({ ...CALM, level: 2 })
    expect(files('sfxBus')[0]).toMatchObject({ loopStart: 0, loopEnd: 0 })
    assets = assets.map((asset) => ({ ...asset, start_ms: 2000, intro_end_ms: 5000, end_ms: 18_000 }))
    send()
    await settle()
    audio.advance(1)
    const [file, ...others] = files('sfxBus')
    expect(others).toEqual([])
    expect(file.buffer!.duration).toBeCloseTo(16)
    expect(file).toMatchObject({ loop: true, loopStart: expect.closeTo(3), loopEnd: expect.closeTo(16) })
    // Outside of the cut it is as none
    assets = assets.map((asset) => ({ ...asset, intro_end_ms: 1000 }))
    send()
    await settle()
    audio.advance(1)
    expect(files('sfxBus')).toMatchObject([{ loop: true, loopStart: 0 }])
  })

  it('uses the echo that the Keeper chose', async () => {
    await change('mythos.level2_drone', { dsp_params: { echo_seconds: 10 } })
    session.apply({ ...CALM, level: 2 })
    audio.advance(4)
    session.apply(CALM)
    audio.advance(9)
    expect(files('sfxBus')).toHaveLength(1)
    audio.advance(1.5)
    expect(audio.playingOn('sfxBus')).toEqual([])
  })

  it('changes its source in the middle of level 2, and the old one is gone', async () => {
    session.apply({ ...CALM, level: 2 })
    audio.advance(4)
    await change('mythos.level2_drone', { mode: 'synthetic' })
    audio.advance(1)
    expect(files('sfxBus')).toEqual([])
    const drones = () => synths('sfxBus').filter((source) => !Number.isFinite(source.endsAt)).length
    const count = drones()
    expect(count).toBeGreaterThan(5)

    await useFile('mythos.level2_drone', 1)
    audio.advance(1)
    expect(files('sfxBus')).toHaveLength(1)
    expect(drones()).toBe(0)

    // Back and forth, faster than any fade
    for (const mode of ['synthetic', 'custom', 'synthetic', 'custom', 'synthetic'] as const) await change('mythos.level2_drone', { mode })
    audio.advance(1)
    expect(files('sfxBus')).toEqual([])
    expect(drones()).toBe(count)
    session.apply(CALM)
    audio.advance(4)
    expect(audio.playingOn('sfxBus')).toEqual([])
  })

  it('is cut by the vacuum, and gone when the session is left', () => {
    session.apply({ ...CALM, level: 2 })
    audio.advance(3)
    session.apply({ ...CALM, level: 2, isVacuum: true })
    audio.advance(0.2)
    expect(audio.playingOn('sfxBus')).toEqual([])
    session.apply({ ...CALM, level: 2 })
    audio.advance(3)
    session.leave()
    audio.advance(1.5)
    expect(audio.playingOn('sfxBus')).toEqual([])
  })
})

describe('the recordings that come with the app', () => {
  const record = async (ids: RecordingId[], duration = 20) => {
    for (const id of ids) library.recordings.set(nativeRecordingUrl(id), { duration })
    native.setRecordings(ids)
    await settle()
  }

  it('play instead of the synthesizer, and a file of the Keeper plays instead of them', async () => {
    await record(['mythos.level2_drone'])
    session.enter({ ...CALM, level: 2 })
    audio.advance(3)
    expect(files('sfxBus').map(({ loop, buffer }) => [loop, Math.round(buffer!.duration)])).toEqual([[true, 20]])
    expect(synths('sfxBus')).toEqual([])
    addFile(1, 30)
    await useFile('mythos.level2_drone', 1)
    audio.advance(1)
    expect(files('sfxBus').map(({ buffer }) => Math.round(buffer!.duration))).toEqual([30])
    expect(native.playsRecording('mythos.level2_drone')).toBe(false)
    await change('mythos.level2_drone', { mode: 'synthetic' })
    audio.advance(1)
    expect(files('sfxBus').map(({ buffer }) => Math.round(buffer!.duration))).toEqual([20])
  })

  it('give their place to the synthesizer when they cannot be read, without a warning on the screen', async () => {
    native.setRecordings(['mythos.level2_drone'])
    await settle()
    session.enter({ ...CALM, level: 2 })
    audio.advance(3)
    expect(files('sfxBus')).toEqual([])
    expect(synths('sfxBus').length).toBeGreaterThan(5)
    expect(native.getProblems().size).toBe(0)
  })

  it('take the place of a file of the Keeper that is missing', async () => {
    await record(['mythos.level2_drone'])
    addFile(1, 30, { missing_flag: 1 })
    await useFile('mythos.level2_drone', 1)
    expect(native.playsRecording('mythos.level2_drone')).toBe(true)
    expect(native.getProblems().get('mythos.level2_drone')).toBe('missing')
  })

  it('follow the terrain of the chase, and one without its file has the synthesizer', async () => {
    await record(['chase.pulse_loop'], 20)
    await record(['chase.pulse_loop', 'chase.pulse_loop.vehicle'], 24)
    const heard = async (style: ChaseStyle) => {
      const sound = native.start('chase.pulse_loop', audio.AudioEngine.bus.sfxBus, { chase: { style, pace: 0.5 } })
      await settle()
      audio.advance(1)
      const lengths = files('sfxBus').map(({ buffer }) => Math.round(buffer!.duration))
      const isSynthetic = synths('sfxBus').length > 0
      sound?.stop(0)
      audio.advance(2)
      return [lengths, isSynthetic]
    }
    expect(await heard('vehicle')).toEqual([[24], false])
    expect(await heard('cosmic')).toEqual([[], true])
    expect(await heard('foot')).toEqual([[20], false])
    addFile(1, 30)
    await useFile('chase.pulse_loop', 1)
    expect(await heard('vehicle')).toEqual([[30], false])
  })

  it('leave the skip of the record to the music, with the needle over it', async () => {
    await record(['sanity.vinyl_glitch'], 4)
    session.enter({ ...CALM, threshold: 'broken' })
    audio.advance(1.1)
    expect([...audio.ctx.sources].filter(isFile)).toHaveLength(1)
    expect(audio.ctx.nodes.some((node) => node instanceof FakeDelay && node.delayTime.value === 0.11)).toBe(true)
  })
})

it('drops a file that finishes loading after the level was left', async () => {
  addFile(1, 20)
  const release = library.hold(1)
  await useFile('mythos.level2_drone', 1)
  session.enter({ ...CALM, level: 2 })
  audio.advance(1)
  session.apply(CALM)
  audio.advance(4)
  release()
  await settle()
  audio.advance(1)
  expect(audio.playingOn('sfxBus')).toEqual([])
})

describe('what plays is what is configured now', () => {
  it('turns off, on, up and down while it sounds', async () => {
    session.enter({ ...CALM, level: 2 })
    audio.advance(3)
    const [source] = audio.playingOn('sfxBus')
    const full = levelBetween(source, audio.bus.sfxBus)
    await change('mythos.level2_drone', { volume: 0.5 })
    audio.advance(0.1)
    expect(levelBetween(source, audio.bus.sfxBus)).toBeCloseTo(full / 2)

    await change('mythos.level2_drone', { enabled: false })
    audio.advance(1)
    expect(audio.playingOn('sfxBus')).toEqual([])
    await change('mythos.level2_drone', { enabled: true })
    audio.advance(1)
    expect(audio.playingOn('sfxBus').length).toBeGreaterThan(0)
  })

  it('starts the synthesizer again once, after the last value of a drag', async () => {
    session.enter({ ...CALM, level: 2 })
    audio.advance(3)
    const count = audio.playingOn('sfxBus').length
    const before = audio.ctx.nodes.length
    for (let pitch = 39; pitch < 60; pitch++) {
      await change('mythos.level2_drone', { dsp_params: { pitch_hz: pitch } })
      audio.advance(0.025)
    }
    audio.advance(1)
    expect(audio.playingOn('sfxBus')).toHaveLength(count)
    expect(audio.ctx.nodes.length - before).toBeLessThan(count * 6)
    const pitches = audio.playingOn('sfxBus').flatMap((source) => ('frequency' in source ? [(source.frequency as { value: number }).value] : []))
    expect(pitches).toContain(59)
    expect(pitches).not.toContain(38)
  })

  it('turns the bed of level 1 on, only at level 1', async () => {
    session.enter(CALM)
    await change('mythos.level1_bed', { enabled: true })
    audio.advance(1)
    expect(audio.playingOn('sfxBus').length).toBeGreaterThan(0)
    session.leave()
    audio.advance(1.5)
    expect(audio.playingOn('sfxBus')).toEqual([])
    // Entering again at the same level
    session.enter(CALM)
    audio.advance(1)
    expect(audio.playingOn('sfxBus').length).toBeGreaterThan(0)
  })
})

describe('a file that cannot be used', () => {
  const expectSynth = (slot: NativeSoundId, problem: string) => {
    session.enter({ ...CALM, level: 2 })
    audio.advance(1)
    expect(files('sfxBus')).toEqual([])
    expect(synths('sfxBus').length).toBeGreaterThan(5)
    expect(native.getProblems().get(slot)).toBe(problem)
  }

  it.each([
    ['missing', { missing_flag: 1 as const }, 20],
    ['too_long', {}, 601]
  ])('gives the slot back to the synthesizer: %s', async (problem, data, duration) => {
    addFile(1, duration, data)
    await useFile('mythos.level2_drone', 1)
    await settle()
    expectSynth('mythos.level2_drone', problem)
  })

  it('does the same when the file does not open, and tries again when it is another one', async () => {
    addFile(1, 20)
    library.files.delete(1)
    await useFile('mythos.level2_drone', 1)
    await settle()
    expectSynth('mythos.level2_drone', 'unreadable')
    library.files.set(1, { duration: 20 })
    assets = [{ ...assets[0], file_path: 'found.wav' }]
    send()
    await settle()
    audio.advance(1)
    expect(native.getProblems().size).toBe(0)
    expect(files('sfxBus')).toHaveLength(1)
    expect(audio.playingOn('sfxBus')).toHaveLength(1)
  })
})

it('keeps the loop of a file that is too long only for a sound that plays once', async () => {
  // 77 MB decoded: more than the memory of the short sounds, less than that of the loops
  Reflect.set(audio.ctx, 'decodeAudioData', async (duration: number) =>
    new FakeBuffer({ length: duration * 8000, numberOfChannels: 8, sampleRate: 8000 }))
  addFile(1, 300)
  await useFile('mythos.level2_drone', 1)
  session.enter({ ...CALM, level: 2 })
  audio.advance(1)
  expect(files('sfxBus')).toHaveLength(1)

  await useFile('push.fail_impact', 1)
  await settle()
  expect([...native.getProblems()]).toEqual([['push.fail_impact', 'too_long']])
  audio.advance(1)
  expect(files('sfxBus')).toHaveLength(1)
  expect(synths('sfxBus')).toEqual([])
})

describe('the quiet slots', () => {
  const loud = (id: number, peak: number, data: Partial<Asset> = {}) => {
    const decode = Reflect.get(audio.ctx, 'decodeAudioData') as (duration: number) => Promise<{ getChannelData: (i: number) => Float32Array }>
    Reflect.set(audio.ctx, 'decodeAudioData', async (duration: number) => {
      const buffer = await decode(duration)
      buffer.getChannelData(0).fill(peak)
      return buffer
    })
    addFile(id, 20, data)
  }

  it.each(['madness.sensory_tinnitus', 'mythos.vacuum_hum'] as const)('%s never passes its limit with a loud file', async (id) => {
    loud(1, 1)
    await useFile(id, 1)
    const { bus, peak, maxVolume } = slotOf(id)
    const sound = native.start(id, audio.AudioEngine.bus[bus])
    audio.advance(1)
    expect(levelBetween(files(bus)[0], audio.bus[bus])).toBeCloseTo(peak!)
    // More than the control gives, as a pack can ask
    await change(id, { volume: 2 })
    audio.advance(1)
    const limit = levelBetween(files(bus)[0], audio.bus[bus])
    expect(limit).toBeCloseTo(peak! * maxVolume)
    if (id === 'madness.sensory_tinnitus') expect(limit).toBeLessThanOrEqual(0.12 + 1e-9)
    sound.stop()
  })

  it.each([
    ['the radio filter', { filter_type: 'bandpass' }, 2], ['a pan to one side', { pan: -1 }, 2 ** 0.75]
  ] as const)('leaves room for what %s lifts', async (_name, sound, lift) => {
    loud(1, 1, sound)
    await useFile('madness.sensory_tinnitus', 1)
    expect(native.clipOf('madness.sensory_tinnitus')!.gain).toBeCloseTo(slotOf('madness.sensory_tinnitus').peak! / lift)
  })

  it('also holds the synthesizer of the tinnitus under 0.12', async () => {
    await change('madness.sensory_tinnitus', { volume: 2 })
    native.start('madness.sensory_tinnitus', audio.AudioEngine.bus.madnessBus)
    audio.advance(2)
    const sum = audio.playingOn('madnessBus').reduce((total, source) => total + levelBetween(source, audio.bus.madnessBus), 0)
    expect(sum).toBeCloseTo(0.12)
  })
})

describe('files mastered loud', () => {
  const RATE = 8000
  const dense = (time: number) => Math.sin(2 * Math.PI * 100 * time)
  /** Hits that die out, with the same peak as the tone and much less in between. */
  const hits = (time: number) => Math.cos(2 * Math.PI * 100 * time) * Math.exp(-(time % 0.7) * 12)
  const db = (level: number) => 20 * Math.log10(level)

  /** What a slot plays with a file normalized to 0 dBFS, or to `gain`: the volume, and the loudness and the peak it gives. */
  async function heard(id: NativeSoundId, sampleAt: (time: number) => number, gain = 1) {
    Reflect.set(audio.ctx, 'decodeAudioData', async (duration: number) => {
      const buffer = new FakeBuffer({ length: duration * RATE, sampleRate: RATE })
      buffer.getChannelData(0).forEach((_, i, samples) => (samples[i] = sampleAt(i / RATE) * gain))
      return buffer
    })
    const asset = assets.length + 1
    addFile(asset, 20)
    await change(id, { mode: 'custom', custom_asset_id: asset, enabled: true })
    const { clip, gain: level } = native.clipOf(id)!
    const { peak, rms } = levelsOf(clip)
    const volume = level * native.config(id).volume
    return { level, loudness: db(rms * volume), peak: peak * volume }
  }

  it.each([['a tone', dense], ['hits', hits]])('keeps the endings of a pushed roll level with the top of the tension: %s', async (_name, sampleAt) => {
    const top = await heard('push.tension_loop', sampleAt)
    for (const id of ['push.success_chord', 'push.fail_impact'] as const) {
      const ending = await heard(id, sampleAt)
      expect(Math.abs(ending.loudness - top.loudness), id).toBeLessThan(1)
      // -3 dBFS, where the limiter starts
      expect(ending.peak, id).toBeLessThan(0.7)
    }
    expect(top.peak).toBeLessThan(0.7)
    // The first second, at the volume where the tension begins
    expect(db(native.param('push.tension_loop', 'start_volume'))).toBeGreaterThan(-3.5)
  })

  it.each([['a tone', dense], ['hits', hits]])('goes up by steps in the levels of the Mythos, under the limiter: %s', async (_name, sampleAt) => {
    const bed = await heard('mythos.level1_bed', sampleAt)
    const drone = await heard('mythos.level2_drone', sampleAt)
    const encounter = [await heard('mythos.level3_ambience', sampleAt), await heard('mythos.level3_heartbeat', sampleAt)]
    const together = 10 * Math.log10(encounter.reduce((sum, { loudness }) => sum + 10 ** (loudness / 10), 0))
    expect(drone.loudness - bed.loudness).toBeGreaterThan(3)
    expect(together - drone.loudness).toBeGreaterThan(3)
    // Even if the two peaks meet
    expect(encounter.reduce((sum, { peak }) => sum + peak, 0)).toBeLessThan(0.7)
  })

  it('never makes a quiet file louder, and keeps the volume it has in the library', async () => {
    expect((await heard('push.fail_impact', dense, 0.05)).level).toBe(1)
    assets = assets.map((asset) => ({ ...asset, volume: 0.5 }))
    send()
    expect(native.clipOf('push.fail_impact')!.gain).toBe(0.5)
  })

  it('leaves the other slots as they are', async () => {
    expect((await heard('madness.phobia_sting', dense)).level).toBe(1)
  })
})

describe('sounds that play once', () => {
  it('plays a long blow of the Keeper after the silence, and stops it with everything else', async () => {
    addFile(1, 60)
    await useFile('push.fail_impact', 1)
    await change('push.fail_impact', { dsp_params: { silence_seconds: 2 } })
    session.enter(CALM)
    session.apply({ ...CALM, isPushing: true })
    audio.advance(2)
    session.apply({ ...CALM, lastPush: 'fail' })
    audio.advance(1.9)
    expect(audio.playingOn('madnessBus')).toEqual([])
    audio.advance(0.2)
    expect(files('madnessBus')).toHaveLength(1)
    const { AssetPlayer } = await import('./AssetPlayer')
    AssetPlayer.stopAll()
    audio.advance(0.6)
    expect(audio.playingOn('madnessBus')).toEqual([])
    expect(audio.level('ambientBus')).toBe(1)
  })

  it('limits a long file that opens a bout, and gives the music back when the bout ends', async () => {
    addFile(1, 60)
    await useFile('madness.paranoia_steps', 1)
    session.enter(CALM)
    // The next sound of the paranoia only comes at 12 s
    session.apply({ ...CALM, bouts: new Map([[1, { kind: 'paranoia', rounds: 1 }]]) })
    audio.advance(2)
    expect(files('madnessBus')).toHaveLength(1)
    expect(synths('madnessBus')).toEqual([])
    audio.advance(8)
    expect(audio.playingOn('madnessBus')).toEqual([])
    session.apply(CALM)
    audio.advance(4)
    expect(audio.level('ambientBus')).toBe(1)
  })
})

describe('a sound that ends while its slot changes', () => {
  const playToTheEnd = async (update: () => Promise<void>) => {
    const { NativeSoundPreview } = await import('./NativeSoundPreview')
    await NativeSoundPreview.play('push.success_chord')
    audio.advance(4.95)
    expect(NativeSoundPreview.getPlaying()).toBe('push.success_chord')
    await update()
    audio.advance(0.1)
    expect(NativeSoundPreview.getPlaying()).toBeNull()
  }

  it('does not start again with the new value', async () => {
    await playToTheEnd(() => change('push.success_chord', { dsp_params: { transpose: 3 } }))
    audio.advance(0.5)
    expect(audio.playingOn('madnessBus')).toEqual([])
  })

  it('does not start again with a file that was still being read', async () => {
    addFile(1, 20)
    const release = library.hold(1)
    await playToTheEnd(() => useFile('push.success_chord', 1))
    release()
    await settle()
    audio.advance(0.5)
    expect(audio.playingOn('madnessBus')).toEqual([])
  })
})

it('raises the tension of a file as it does with the heart, and keeps the place when the source changes', async () => {
  addFile(1, 60)
  await useFile('push.tension_loop', 1)
  session.enter(CALM)
  session.apply({ ...CALM, isPushing: true })
  audio.advance(6.5)
  const level = () => levelBetween(files('madnessBus')[0], audio.bus.madnessBus)
  expect(level()).toBeCloseTo(0.85, 2)
  await change('push.tension_loop', { volume: 0.5 })
  audio.advance(0.1)
  expect(level()).toBeCloseTo(0.426, 2)
  audio.advance(13)
  expect(level()).toBeCloseTo(0.5)
})

describe('the scratched record', () => {
  const quietest = (seconds: number) => {
    let level = 1
    for (let i = 0; i < seconds / 0.025; i++) {
      audio.advance(0.025)
      level = Math.min(level, audio.level('ambientBus'))
    }
    return level
  }

  it('plays the file in a hole of the music, and none after the music heals', async () => {
    addFile(1, 5)
    await useFile('sanity.vinyl_glitch', 1)
    session.enter({ ...CALM, threshold: 'broken' })
    audio.advance(0.5)
    expect(quietest(1)).toBeLessThan(0.01)
    expect(files('ambientBus').length + [...audio.ctx.sources].filter(isFile).length).toBeGreaterThan(0)
    session.leave()
    audio.advance(0.2)
    expect([...audio.ctx.sources].filter(isFile)).toEqual([])
    expect(quietest(10)).toBeGreaterThan(0.99)
  })

  it('stops skipping when it is turned off, and obeys the length of the skip', async () => {
    session.enter({ ...CALM, threshold: 'broken' })
    await change('sanity.vinyl_glitch', { dsp_params: { skip_seconds: 0.2 } })
    expect(audio.ctx.nodes.some((node) => node instanceof FakeDelay && node.delayTime.value === 0.2)).toBe(true)
    await change('sanity.vinyl_glitch', { enabled: false })
    audio.advance(0.1)
    expect(quietest(12)).toBeGreaterThan(0.99)
  })
})

describe('preview', () => {
  const load = async () => (await import('./NativeSoundPreview')).NativeSoundPreview

  it.each(NATIVE_SOUND_IDS)('%s is heard in its bus, one at a time, and stops', async (id) => {
    const preview = await load()
    const awake = audio.ctx.sources.size
    await preview.play(id)
    audio.advance(0.5)
    const { bus } = slotOf(id)
    expect(preview.getPlaying()).toBe(id)
    expect(audio.playingOn(bus).length).toBeGreaterThan(0)
    for (const other of ['ambientBus', 'sfxBus', 'voiceBus', 'madnessBus'] as const) {
      expect(audio.level(other), other).toBe(1)
      if (other !== bus) expect(audio.playingOn(other), other).toEqual([])
    }
    preview.stop()
    audio.advance(1)
    expect(preview.getPlaying()).toBeNull()
    expect(audio.playingOn(bus)).toEqual([])
    expect(audio.ctx.sources.size).toBe(awake)
  })

  it('ends by itself with a sound that has an end, and with "Parar tudo"', async () => {
    const preview = await load()
    await preview.play('push.success_chord')
    audio.advance(6)
    expect(preview.getPlaying()).toBeNull()
    await preview.play('mythos.level2_drone')
    audio.advance(1)
    const { AssetPlayer } = await import('./AssetPlayer')
    AssetPlayer.stopAll()
    expect(preview.getPlaying()).toBeNull()
    audio.advance(1)
    expect(audio.playingOn('sfxBus')).toEqual([])
  })
})

describe('what the editor does to a file', () => {
  const shape = async (data: Partial<Asset>) => {
    assets = assets.map((asset) => ({ ...asset, ...data }))
    send()
    await settle()
  }

  it('is heard in the slot, and changes the sound that is playing', async () => {
    addFile(1, 20, { pitch_semitones: 12 })
    await useFile('mythos.level2_drone', 1)
    session.enter({ ...CALM, level: 2 })
    audio.advance(3)
    expect(files('sfxBus').map(({ playbackRate }) => playbackRate.value)).toEqual([2])
    await shape({ pitch_semitones: -12, volume_jitter_db: 12, pitch_jitter_cents: 300 })
    audio.advance(1)
    // A loop is not a shot: nothing is drawn
    expect(files('sfxBus').map(({ playbackRate }) => playbackRate.value)).toEqual([0.5])
    // The same file again is not another sound
    const [playing] = files('sfxBus')
    await shape({ title: 'Other' })
    audio.advance(1)
    expect(files('sfxBus')).toEqual([playing])
  })

  it('fades a sound that plays once by its real length', async () => {
    addFile(1, 20, { pitch_semitones: 12, fade_out_ms: 4000 })
    await useFile('push.success_chord', 1)
    session.enter({ ...CALM, isPushing: true })
    session.apply({ ...CALM, lastPush: 'success' })
    audio.advance(5)
    const [file] = files('madnessBus')
    const before = levelBetween(file, audio.bus.madnessBus)
    audio.advance(3)
    expect(levelBetween(file, audio.bus.madnessBus)).toBeCloseTo(before / 2)
    audio.advance(2.1)
    expect(audio.playingOn('madnessBus')).toEqual([])
  })
})
