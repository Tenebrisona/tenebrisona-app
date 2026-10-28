import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FakeBufferSource, levelBetween, pathsBetween } from './testing/fake-audio-context'
import type { FakeGain, FakeNode } from './testing/fake-audio-context'
import { FakeLibrary } from './testing/fake-media'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { NEW_ASSET } from '../shared/testing/new-asset'
import type { Asset } from '../shared/types/investigation.types'
import { NO_VOICE_TEXTS, VOICE_PARAM_IDS, VOICE_PARAM_RANGES } from '../shared/voice-presets'
import type { CustomVoicePreset, VoiceParamId } from '../shared/voice-presets'

let audio: LoadedAudio
let library: FakeLibrary
let recorded: FakeNode
let player: typeof import('./AssetPlayer').AssetPlayer
let voices: CustomVoicePreset[]
const getVoicePresets = vi.fn(async () => voices)
const measureVoice = vi.fn(async () => {})
/** Before any sound. */
let idle: { sources: number; timers: number }

/** An echo of 0.5 s that is 60 dB down after the 1 + 3 / log10(2) turns of its feedback. */
const ECHO = { echo_delay_ms: 500, echo_feedback: 0.5 }
const ECHO_SECONDS = 0.5 * (1 + 3 / Math.log10(2)) + 0.15

const voice = (id: number, change: Partial<CustomVoicePreset> = {}): CustomVoicePreset => ({
  ...(Object.fromEntries(VOICE_PARAM_IDS.map((param) => [param, VOICE_PARAM_RANGES[param].neutral])) as Record<VoiceParamId, number>),
  ...NO_VOICE_TEXTS, id, name: `Voice ${id}`, quick_knobs: ['pitch_semitones', 'reverb_mix'], is_builtin: 0, created_at: '', updated_at: '', ...change
})
const line = (changes: Partial<Asset> = {}): Asset =>
  ({ ...NEW_ASSET, id: 1, title: 'Line', type: 'voice', file_path: 'line.wav', linked_voice_preset_id: 5, ...changes })

beforeEach(async () => {
  voices = [voice(5, ECHO)]
  getVoicePresets.mockClear()
  measureVoice.mockClear()
  audio = await loadAudio()
  library = new FakeLibrary(audio.ctx)
  library.files.set(1, { duration: 2 })
  recorded = (await import('./RecordedVoice')).recordedVoice as unknown as FakeNode
  vi.stubGlobal('window', { api: { getVoicePresets } })
  vi.doMock('./voice-loudness', async (original) => ({
    ...(await original<object>()), measureVoice, levelOf: () => (measureVoice.mock.calls.length > 0 ? 2 : null)
  }))
  player = (await import('./AssetPlayer')).AssetPlayer
  idle = { sources: audio.ctx.sources.size, timers: vi.getTimerCount() }
})
afterEach(() => {
  unloadAudio()
  vi.doUnmock('./voice-loudness')
  vi.restoreAllMocks()
})

const playing = () => [...player.getPlayingIds()]
/** The files that play, and not the noises of the chains. */
const files = () => [...audio.ctx.sources].filter((source): source is FakeBufferSource => source instanceof FakeBufferSource && source.buffer?.duration === 2)
const heard = () => audio.playingOn('voiceBus')
/** How loud the finished voice is: its volume and its fades. The gate of the voice itself only opens with real sound. */
const levelAfterVoice = (source: FakeNode) => pathsBetween(source, recorded)[0].slice(-3, -1)
  .reduce((level, node) => level * (node as FakeGain).gain.value, 1)
/** What is connected to the way of the recorded lines. */
const doors = () => audio.ctx.nodes.filter((node) => [...node.outputs].some((output) => output === recorded))
const expectNothingLeft = () => {
  // One is the source that keeps it awake
  expect(doors()).toHaveLength(1)
  expect(audio.ctx.sources.size).toBe(idle.sources)
  expect(vi.getTimerCount()).toBe(idle.timers)
}

it('sends the line through its voice, and leaves its volume for after it', async () => {
  await player.fire(line({ volume: 0.25, measured_lufs: -23 }))
  audio.advance(0.5)
  const [source] = files()
  const [input] = [...source.outputs] as FakeNode[]
  // From the level of the file to the one of a microphone
  expect(input).toMatchObject({ gain: { value: expect.closeTo(10 ** (-15 / 20), 5) as number } })
  expect(pathsBetween(source, audio.bus.voiceBus).length).toBeGreaterThan(1)
  expect(audio.bus.sfxBus.outputs.size).toBe(1)
  expect(levelAfterVoice(source)).toBeCloseTo(0.25)
  player.setVolume(1, 0.5)
  audio.advance(0.5)
  expect(levelAfterVoice(source)).toBeCloseTo(0.5)
})

it('is over with the file, and disconnects the voice only after its echo', async () => {
  await player.fire(line())
  audio.advance(1.9)
  expect(playing()).toEqual([1])
  expect(audio.level('ambientBus')).toBeCloseTo(0.15)
  audio.advance(1)
  expect(playing()).toEqual([])
  expect(audio.level('ambientBus')).toBe(1)
  expect(heard().length).toBeGreaterThan(0)
  audio.advance(ECHO_SECONDS - 1.1)
  expect(doors()).toHaveLength(2)
  audio.advance(1)
  expectNothingLeft()
})

it('stops the line and the echoes at once', async () => {
  await player.fire(line())
  audio.advance(2.5)
  await player.fire(line())
  audio.advance(0.5)
  expect(heard().map(levelAfterVoice).every((level) => level > 0.5)).toBe(true)
  const echoing = heard()
  player.stopAll()
  audio.advance(0.05)
  expect(playing()).toEqual([])
  for (const source of echoing) if (audio.ctx.sources.has(source)) expect(levelAfterVoice(source)).toBeCloseTo(0, 6)
  audio.advance(1)
  expectNothingLeft()
})

it('gives each shot a voice of its own, and starts again without the echo of the last', async () => {
  await player.fire(line())
  await player.fire(line())
  audio.advance(0.1)
  expect(files()).toHaveLength(2)
  expect(doors()).toHaveLength(3)
  await player.fire(line({ retrigger_mode: 'restart' }))
  audio.advance(1)
  expect(files()).toHaveLength(1)
  expect(doors()).toHaveLength(2)
  expect(playing()).toEqual([1])
})

it('plays again, instead of turning off, a line whose echo is all that is left', async () => {
  const item = line({ retrigger_mode: 'toggle' })
  await player.fire(item)
  audio.advance(2.5)
  expect(await player.fire(item)).toBe(true)
  audio.advance(0.5)
  expect(await player.fire(item)).toBe(false)
  audio.advance(1)
  expectNothingLeft()
})

it.each([
  ['its voice is gone', () => (voices = [voice(6)])],
  ['its voice cannot be used', () => (voices = [voice(5, { reverb_mix: 7 })])],
  ['the voice cannot be measured', () => measureVoice.mockRejectedValueOnce(new Error('no'))],
  ['the voices cannot be read', () => getVoicePresets.mockRejectedValueOnce(new Error('no'))]
])('plays clean when %s', async (_, spoil) => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  spoil()
  expect(await player.fire(line({ volume: 0.5 }))).toBe(true)
  expect(levelBetween(files()[0], audio.bus.voiceBus)).toBe(0.5)
  audio.advance(2.1)
  expectNothingLeft()
})

it('reads the voices once, and only for a line that has one', async () => {
  await player.fire(line({ linked_voice_preset_id: null }))
  await player.fire(line({ type: 'sfx' }))
  expect(getVoicePresets).not.toHaveBeenCalled()
  await Promise.all([player.fire(line()), player.fire(line())])
  await player.fire(line())
  expect(getVoicePresets).toHaveBeenCalledTimes(1)
})

it('does not open the voice of a line that was stopped while it loaded', async () => {
  const release = library.hold(1)
  const fired = player.fire(line())
  await settle()
  player.stopAll()
  release()
  expect(await fired).toBe(false)
  expect(doors()).toHaveLength(1)
})

it('starts the next track with the echo of the last one under it', async () => {
  const onDone = vi.fn()
  await player.playTrack(line(), onDone)
  audio.advance(2.1)
  expect(onDone.mock.calls).toEqual([['ended']])
  expect(doors()).toHaveLength(2)
  audio.advance(ECHO_SECONDS + 1)
  expectNothingLeft()
})

it('is heard in the preview, which changes it while it plays', async () => {
  const { AssetPreview } = await import('./AssetPreview')
  await AssetPreview.play(line())
  audio.advance(0.5)
  expect(pathsBetween(files()[0], audio.bus.voiceBus).length).toBeGreaterThan(1)
  AssetPreview.update(line({ linked_voice_preset_id: null }))
  audio.advance(0.2)
  await settle()
  audio.advance(1)
  expect(files()).toHaveLength(1)
  expect(levelBetween(files()[0], audio.bus.voiceBus)).toBeCloseTo(1)
  AssetPreview.stop()
  audio.advance(1)

  await AssetPreview.play(line())
  audio.advance(2.5)
  expect(AssetPreview.position()).toBeNull()
  expect(doors()).toHaveLength(2)
  AssetPreview.stop()
  audio.advance(1)
  expectNothingLeft()
})

it('knows how long each voice goes on', async () => {
  const { tailOf } = await import('./linked-voice')
  const { toChainParams } = await import('./voice-presets')
  const of = (change: Partial<CustomVoicePreset>) => tailOf(toChainParams(voice(1, change)))
  expect(of({})).toBeCloseTo(0.15)
  expect(of(ECHO)).toBeCloseTo(ECHO_SECONDS)
  expect(of({ reverb_mix: 0.5 })).toBeCloseTo(1.95)
  expect(of({ echo_delay_ms: 1000, echo_feedback: 0.9 })).toBe(12)
})
