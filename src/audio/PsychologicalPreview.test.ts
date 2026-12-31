import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeLibrary } from './testing/fake-media'
import { FakePools, filesAmong } from './testing/fake-pools'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { NEW_ASSET } from '../shared/testing/new-asset'
import type { Asset } from '../shared/types/investigation.types'
import { BOUT_KINDS } from '../shared/types/sanity.types'

let audio: LoadedAudio
let library: FakeLibrary
let pools: FakePools
let preview: typeof import('./PsychologicalPreview').PsychologicalPreview
let idleTimers: number

beforeEach(async () => {
  audio = await loadAudio()
  library = new FakeLibrary(audio.ctx)
  pools = new FakePools(library, (await import('./StingerPools')).StingerPools)
  preview = (await import('./PsychologicalPreview')).PsychologicalPreview
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  idleTimers = vi.getTimerCount()
})
afterEach(() => {
  vi.restoreAllMocks()
  unloadAudio()
})

const files = () => filesAmong(audio.playingOn('madnessBus'))
function expectNothingLeft(): void {
  expect(preview.getPlaying()).toBeNull()
  for (const bus of ['ambientBus', 'sfxBus', 'madnessBus'] as const) {
    expect(audio.playingOn(bus), bus).toEqual([])
    expect(audio.level(bus), bus).toBe(1)
  }
  expect(audio.cutoff('ambientBus')).toBe(20000)
  expect(vi.getTimerCount()).toBe(idleTimers)
}

it.each(BOUT_KINDS)('%s is heard over an old record for about 18 s', async (kind) => {
  const target = { type: 'bout', kind } as const
  await preview.play(target)
  audio.advance(1)
  expect(preview.getPlaying()).toBe(target)
  expect(audio.playingOn('ambientBus').length).toBeGreaterThan(0)
  expect(audio.level('sfxBus')).toBeLessThan(1)
  expect(audio.playingOn('madnessBus')).toEqual([])
  audio.advance(2)
  expect(audio.playingOn('madnessBus').length).toBeGreaterThan(0)
  audio.advance(16.5)
  expectNothingLeft()
})

it('hears a bout from its opening to what follows it', async () => {
  pools.add('faint', 1, 2.5, { moment: 'opening' })
  pools.add('faint', 2, 4, { moment: 'after' })
  await pools.send()
  await preview.play({ type: 'bout', kind: 'faint' })
  const playing = () => files().map(({ buffer }) => buffer!.duration)
  audio.advance(2)
  expect(playing()).toEqual([2.5])
  audio.advance(3)
  expect(playing()).toEqual([])
  audio.advance(1)
  expect(playing()).toEqual([4])
  preview.stop()
  audio.advance(2)
  expectNothingLeft()
})

it('deforms the music that is on instead of the old record', async () => {
  library.files.set(9, { duration: 60 })
  const { AssetPlayer } = await import('./AssetPlayer')
  const { NEW_ASSET } = await import('../shared/testing/new-asset')
  void AssetPlayer.startLoop({ ...NEW_ASSET, id: 9, title: 'Jazz', type: 'music', file_path: 'jazz.wav' })
  await settle()
  const before = audio.playingOn('ambientBus').length
  await preview.play({ type: 'bout', kind: 'faint' })
  audio.advance(1)
  expect(audio.playingOn('ambientBus')).toHaveLength(before)
  expect(audio.level('ambientBus')).toBeCloseTo(0.2)
})

it('plays one file alone, even one that is off, and ends with it', async () => {
  pools.add('faint', 1, 4, { enabled: false })
  await pools.send()
  const target = { type: 'stinger', id: 1 } as const
  await preview.play(target)
  audio.advance(1)
  expect(preview.getPlaying()).toBe(target)
  expect(files()).toHaveLength(1)
  expect(audio.playingOn('ambientBus')).toEqual([])
  expect(audio.level('sfxBus')).toBe(1)
  audio.advance(4)
  expectNothingLeft()
})

it('ends when the file cannot be read, and drops one that is read too late', async () => {
  pools.add('faint', 1, 4)
  library.files.delete(1)
  await preview.play({ type: 'stinger', id: 1 })
  expect(preview.getPlaying()).toBeNull()

  pools.add('faint', 2, 4, { enabled: false })
  const release = library.hold(2)
  await pools.send()
  const playing = preview.play({ type: 'stinger', id: 2 })
  await settle()
  expect(preview.getPlaying()).toEqual({ type: 'stinger', id: 2 })
  preview.stop()
  release()
  await playing
  audio.advance(1)
  expectNothingLeft()
})

it('stops with "Parar tudo"', async () => {
  await preview.play({ type: 'bout', kind: 'mania' })
  audio.advance(3)
  const { AssetPlayer } = await import('./AssetPlayer')
  AssetPlayer.stopAll()
  audio.advance(1)
  expectNothingLeft()
})

it('never plays together with the preview of a native sound', async () => {
  const { NativeSoundPreview } = await import('./NativeSoundPreview')
  await NativeSoundPreview.play('mythos.level2_drone')
  await preview.play({ type: 'bout', kind: 'mania' })
  expect(NativeSoundPreview.getPlaying()).toBeNull()
  audio.advance(2)
  await NativeSoundPreview.play('mythos.level2_drone')
  expect(preview.getPlaying()).toBeNull()
  expect(NativeSoundPreview.getPlaying()).toBe('mythos.level2_drone')
  audio.advance(1)
  expect(audio.playingOn('madnessBus')).toEqual([])
  NativeSoundPreview.stop()
  audio.advance(1)
  expectNothingLeft()
})

describe('over a track of the library', () => {
  const TRACK: Asset = { ...NEW_ASSET, id: 9, title: 'Jazz', type: 'music', file_path: 'jazz.wav', volume: 0.5, end_ms: 40_000, fade_in_ms: 20_000 }
  const track = () => filesAmong(audio.playingOn('ambientBus')).filter(({ buffer }) => buffer?.duration === 40)
  const wobble = async () => {
    const { MusicWobble } = await import('./MusicWobble')
    return (Reflect.get(MusicWobble, 'tremor') as { gain: AudioParam }).gain.value
  }
  beforeEach(() => library.files.set(9, { duration: 60 }))

  it.each([
    { type: 'bout', kind: 'faint' }, { type: 'shock', kind: 'loss_major' }, { type: 'threshold', threshold: 'abyss' }
  ] as const)('$type changes the track itself, and leaves nothing', async (target) => {
    await preview.play(target, TRACK)
    audio.advance(1)
    // The only sound of the bus, at its own volume and without its slow start
    expect(track()).toHaveLength(1)
    expect(audio.playingOn('ambientBus')).toHaveLength(1)
    const isBefore = { bout: 1, shock: 0, threshold: 1 }[target.type]
    expect(Number(audio.level('ambientBus') < 1 || audio.cutoff('ambientBus') < 20_000)).toBe(isBefore)
    audio.advance(1)
    expect(await wobble()).toBeCloseTo(target.type === 'shock' ? 0.3 : 0)
    if (target.type === 'threshold') expect(audio.cutoff('ambientBus')).toBeCloseTo(200)
    preview.stop()
    audio.advance(2)
    expect(await wobble()).toBeCloseTo(0)
    expectNothingLeft()
  })

  it('ends by itself, also a threshold, which has more time', async () => {
    await preview.play({ type: 'threshold', threshold: 'broken' }, TRACK)
    audio.advance(0.5)
    expect(audio.playingOn('madnessBus').length).toBeGreaterThan(0)
    audio.advance(18.5)
    expect(preview.getPlaying()).not.toBeNull()
    audio.advance(3)
    expectNothingLeft()
  })

  it('does not count as playing in the library, and stops with "Parar tudo"', async () => {
    const { AssetPlayer } = await import('./AssetPlayer')
    await preview.play({ type: 'threshold', threshold: 'stressed' }, TRACK)
    expect(AssetPlayer.getPlayingIds().size).toBe(0)
    AssetPlayer.stopAll()
    audio.advance(2)
    expectNothingLeft()
  })

  it('changes nothing when it is stopped while the track is read', async () => {
    const release = library.hold(9)
    const playing = preview.play({ type: 'threshold', threshold: 'abyss' }, TRACK)
    await settle()
    expect(preview.getPlaying()).not.toBeNull()
    preview.stop()
    release()
    await playing
    audio.advance(2)
    expectNothingLeft()
  })

  it('says that the track cannot be read, and ends', async () => {
    library.files.delete(9)
    await expect(preview.play({ type: 'bout', kind: 'mania' }, TRACK)).rejects.toThrow()
    audio.advance(1)
    expectNothingLeft()
  })

  it('uses an old record for a threshold without a track', async () => {
    await preview.play({ type: 'threshold', threshold: 'stressed' })
    audio.advance(1)
    expect(audio.playingOn('ambientBus').length).toBeGreaterThan(0)
    preview.stop()
    audio.advance(2)
    expectNothingLeft()
  })
})

it('hears a bout with its own music, in the place of the track chosen for the test', async () => {
  pools.addMusic('mania', 1, 31)
  pools.addMusic('faint', 2, 32)
  await pools.send()
  await preview.play({ type: 'bout', kind: 'mania' }, pools.assets[1])
  await settle()
  audio.advance(3)
  await settle()
  const playing = () => filesAmong(audio.playingOn('ambientBus')).map(({ buffer }) => buffer!.duration)
  expect(playing()).toEqual([31])
  expect(audio.cutoff('ambientBus')).toBe(20000)
  preview.stop()
  audio.advance(1)
  expectNothingLeft()

  await preview.play({ type: 'track', id: 2, track: pools.music[1], asset: pools.assets[1] })
  await settle()
  audio.advance(1)
  expect(playing()).toEqual([32])
  preview.stop()
  audio.advance(1)
  expectNothingLeft()
})
