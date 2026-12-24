import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FakeLibrary } from './testing/fake-media'
import { FakePools, filesAmong } from './testing/fake-pools'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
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

it.each(BOUT_KINDS)('%s is heard over an old record for about 10 s', async (kind) => {
  const target = { type: 'bout', kind } as const
  await preview.play(target)
  audio.advance(1)
  expect(preview.getPlaying()).toBe(target)
  expect(audio.playingOn('ambientBus').length).toBeGreaterThan(0)
  expect(audio.level('sfxBus')).toBeLessThan(1)
  expect(audio.playingOn('madnessBus')).toEqual([])
  audio.advance(2)
  expect(audio.playingOn('madnessBus').length).toBeGreaterThan(0)
  audio.advance(8.5)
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
