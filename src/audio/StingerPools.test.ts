import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeLibrary } from './testing/fake-media'
import { FakePools } from './testing/fake-pools'
import { FakeBuffer } from './testing/fake-audio-context'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import type { AppStingerId } from '../shared/app-stingers'
import { appStingerUrl, nativeRecordingUrl } from '../shared/local-audio'
import { defaultNativeSound } from '../shared/native-sounds'
import { NEW_ASSET } from '../shared/testing/new-asset'

let audio: LoadedAudio
let library: FakeLibrary
let fake: FakePools
let pools: typeof import('./StingerPools').StingerPools
let native: typeof import('./NativeSounds').NativeSounds

beforeEach(async () => {
  audio = await loadAudio()
  library = new FakeLibrary(audio.ctx)
  pools = (await import('./StingerPools')).StingerPools
  native = (await import('./NativeSounds')).NativeSounds
  fake = new FakePools(library, pools)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  unloadAudio()
})

describe('files with a problem', () => {
  it('are told by stinger, and together with the ones of the slots', async () => {
    const listener = vi.fn()
    native.subscribeProblems(listener)
    fake.add('phobia', 1, 5, { asset: { missing_flag: 1 } })
    fake.add('phobia', 2, 601)
    fake.add('mania', 3, 5)
    library.files.delete(3)
    fake.add('mania', 4, 5)
    await fake.send()
    expect([...pools.getProblems()]).toEqual([[1, 'missing'], [2, 'too_long'], [3, 'unreadable']])
    expect([...native.getProblems()]).toEqual([['stinger:1', 'missing'], ['stinger:2', 'too_long'], ['stinger:3', 'unreadable']])
    expect(native.getProblems().get('madness.phobia_sting')).toBeUndefined()
    expect(listener).toHaveBeenCalled()
    expect(pools.titleOf('stinger:2')).toBe('File 2')
    expect(pools.draw('phobia')).toBeNull()
    expect(pools.draw('mania')?.id).toBe(4)
  })

  it('have another chance when they are asked for, or found again', async () => {
    fake.add('phobia', 1, 5)
    fake.add('phobia', 2, 5, { asset: { missing_flag: 1 } })
    library.files.delete(1)
    await fake.send()
    await expect(pools.open(1)).rejects.toThrow()
    expect(pools.getProblems().get(1)).toBe('unreadable')
    library.files.set(1, { duration: 5 })
    expect((await pools.open(1)).clip.duration).toBe(5)
    fake.assets = fake.assets.map((asset) => ({ ...asset, missing_flag: 0 }))
    await fake.send()
    expect(pools.getProblems().size).toBe(0)
    expect(native.getProblems().size).toBe(0)
  })

  it('do not tell the screens again at every step of a drag', async () => {
    fake.add('phobia', 1, 5, { asset: { missing_flag: 1 } })
    await fake.send()
    const before = pools.getProblems()
    await fake.change(1, { volume: 0.3 })
    expect(pools.getProblems()).toBe(before)
  })
})

describe('memory', () => {
  it('keeps only what can be heard of a file, inside its cut', async () => {
    fake.add('phobia', 1, 300)
    fake.add('phobia', 2, 300, { asset: { start_ms: 10_000, end_ms: 14_000 } })
    await fake.send()
    expect((await pools.open(1)).clip.duration).toBe(30)
    expect((await pools.open(2)).clip.duration).toBe(4)
  })

  it('stops reading ahead at its limit, and reads the others when their turn is near', async () => {
    // 7.3 MB for each file of 30 s
    Reflect.set(audio.ctx, 'decodeAudioData', async (duration: number) =>
      new FakeBuffer({ length: duration * 8000, numberOfChannels: 8, sampleRate: 8000 }))
    for (let id = 1; id <= 20; id++) fake.add(id % 2 ? 'phobia' : 'mania', id, 30)
    await fake.send()
    const read = new Set(library.decoded)
    expect(read.size).toBeGreaterThan(8)
    expect(read.size).toBeLessThan(14)
    // One of each pool in turn
    expect([...read].slice(0, 4)).toEqual([1, 2, 3, 4])
    const heard = new Set<number>()
    for (let i = 0; i < 60; i++) {
      const drawn = pools.draw('phobia')
      if (drawn) heard.add(drawn.id)
      await settle()
    }
    expect(heard.size).toBe(10)
  })

  it('does not wait for a file that is still being read', async () => {
    fake.add('phobia', 1, 5)
    const release = library.hold(1)
    await fake.send()
    expect(pools.draw('phobia')).toBeNull()
    release()
    await settle()
    expect(pools.draw('phobia')?.id).toBe(1)
  })

  it('reads the new file of a sound that was found in another place', async () => {
    fake.add('phobia', 1, 5)
    await fake.send()
    library.files.set(1, { duration: 6 })
    fake.assets = fake.assets.map((asset) => ({ ...asset, file_path: 'found.wav' }))
    await fake.send()
    expect(pools.draw('phobia')?.clip.duration).toBe(6)
  })
})

describe('the stings of the app', () => {
  const PHOBIA: AppStingerId[] = ['phobia_01', 'phobia_02', 'phobia_03']
  /** Each one has a length of its own, and the ones without a length cannot be read. */
  const bring = async (seconds: Partial<Record<AppStingerId, number>>, ids = PHOBIA) => {
    for (const [id, duration] of Object.entries(seconds)) library.recordings.set(appStingerUrl(id as AppStingerId), { duration })
    pools.setAppStingers(ids)
    for (let i = 0; i < ids.length + 1; i++) await settle()
  }
  const lengthOf = (sting: ReturnType<typeof pools.drawOfApp>) => (sting === null || sting === 'slot' ? sting : sting.clip.duration)
  const drawn = (count: number) => Array.from({ length: count }, () => lengthOf(pools.drawOfApp('phobia')))

  it('take turns with the slot, each one once and never twice in a row', async () => {
    await bring({ phobia_01: 2, phobia_02: 3, phobia_03: 4 })
    const heard = drawn(16)
    for (let round = 0; round < 16; round += 4) expect(new Set(heard.slice(round, round + 4))).toEqual(new Set(['slot', 2, 3, 4]))
    expect(heard.some((sound, i) => i > 0 && sound === heard[i - 1])).toBe(false)
    expect(pools.drawOfApp('mania')).toBe('slot')
  })

  it('are never a file of the Keeper, and follow the volume of the slot', async () => {
    await bring({ phobia_01: 2, phobia_02: 3, phobia_03: 4 })
    const sting = [1, 2].map(() => pools.drawOfApp('phobia')).find((one) => one !== null && one !== 'slot')!
    expect(pools.draw('phobia')).toBeNull()
    expect(pools.assetOf(sting.id)).toBeUndefined()
    const full = pools.volumeOf(sting.id)
    expect(full).toBeGreaterThan(0)
    native.configure([{ ...defaultNativeSound('madness.phobia_sting'), volume: 0.5 }], [])
    expect(pools.volumeOf(sting.id)).toBeCloseTo(full / 2)
  })

  it('leave out the ones that cannot be read, without a warning on the screen', async () => {
    await bring({ phobia_02: 3 })
    expect(new Set(drawn(6))).toEqual(new Set(['slot', 3]))
    expect(pools.getProblems().size).toBe(0)
  })

  it('play only in their moment, and never leave an opening without a sound', async () => {
    await bring({ phobia_01: 2, phobia_02: 3, phobia_03: 4 })
    const at = (now: 'opening' | 'after') => new Set(Array.from({ length: 12 }, () => lengthOf(pools.drawOfApp('phobia', now))))
    expect(at('opening')).toEqual(new Set(['slot', 2, 4]))
    expect(at('after')).toEqual(new Set([3, 4]))
    // The files are still being read
    pools.setAppStingers(['faint_01', 'faint_03'])
    expect(pools.drawOfApp('faint', 'opening')).toBe('slot')
    expect(pools.drawOfApp('faint', 'after')).toBeNull()
    // A copy of the app without recordings has only the synthesizer
    pools.setAppStingers([])
    expect(pools.drawOfApp('faint', 'after')).toBe('slot')
  })

  it('give their place to a file that the Keeper chose for the slot, but not to the recording of the slot', async () => {
    await bring({ phobia_01: 2, phobia_02: 3, phobia_03: 4 })
    library.recordings.set(nativeRecordingUrl('madness.phobia_sting'), { duration: 5 })
    native.setRecordings(['madness.phobia_sting'])
    await settle()
    expect(new Set(drawn(4)).size).toBe(4)
    library.files.set(9, { duration: 9 })
    native.configure([{ ...defaultNativeSound('madness.phobia_sting'), mode: 'custom', custom_asset_id: 9 }], [{ ...NEW_ASSET, id: 9, title: 'Mine', type: 'sfx', file_path: '9.wav' }])
    await settle()
    expect(drawn(4)).toEqual(['slot', 'slot', 'slot', 'slot'])
  })
})
