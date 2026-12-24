import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeLibrary } from './testing/fake-media'
import { FakeBufferSource, FakeExternalSource, levelBetween } from './testing/fake-audio-context'
import type { Asset, AssetType } from '../shared/types/investigation.types'
import type { BusName } from './AudioEngine'
import { NEW_ASSET } from '../shared/testing/new-asset'

let audio: LoadedAudio
let library: FakeLibrary
let player: typeof import('./AssetPlayer').AssetPlayer

beforeEach(async () => {
  audio = await loadAudio()
  library = new FakeLibrary(audio.ctx)
  player = (await import('./AssetPlayer')).AssetPlayer
})
afterEach(() => {
  unloadAudio()
  vi.restoreAllMocks()
})

/** Adds a file to the library; its duration is in seconds. */
function asset(id: number, type: AssetType, duration = 60, changes: Partial<Asset> = {}): Asset {
  library.files.set(id, { duration })
  return {
  ...NEW_ASSET,
    id, type, title: `Asset ${id}`, file_path: 'x', spotify_uri: null, volume: 1,
    start_ms: 0, end_ms: null, bpm: null, key: null, tags: [], missing_flag: 0, file_size: null, credit: null, ...changes
  }
}
const playing = () => [...player.getPlayingIds()].sort()
const buffers = () => [...audio.ctx.sources].filter((source) => source instanceof FakeBufferSource)
/** Volumes of the streams and of the decoded sounds that reach a bus and are not silent. */
function volumes(bus: BusName): number[] {
  const streams = audio.ctx.nodes.filter((node) => node instanceof FakeExternalSource)
  return [...streams, ...buffers()].map((node) => levelBetween(node, audio.bus[bus])).filter((level) => level > 0)
}
const isAbout = (value: number) => expect.closeTo(value, 3) as number
/** Lets a loop finish its fades. */
const wait = () => audio.advance(2)

describe('loops', () => {
  it('adds up ambiences and lets only one music play', async () => {
    for (const item of [asset(1, 'ambience'), asset(2, 'ambience'), asset(3, 'music')]) {
      expect(await player.startLoop(item)).toBe(true)
    }
    wait()
    expect(playing()).toEqual([1, 2, 3])
    await player.startLoop(asset(4, 'music'))
    expect(playing()).toEqual([1, 2, 4])
    wait()
    expect(library.open.size).toBe(3)
  })

  it('keeps the last music chosen, even if the first one loads later', async () => {
    const slow = asset(1, 'music')
    const release = library.hold(1)
    const first = player.startLoop(slow)
    await settle()
    expect(await player.startLoop(asset(2, 'music'))).toBe(true)
    release()
    expect(await first).toBe(false)
    wait()
    expect(playing()).toEqual([2])
    expect(library.open.size).toBe(1)
  })

  it('does not stop a music chosen later that is still loading', async () => {
    const [second, third] = [asset(2, 'music'), asset(3, 'music')]
    const [releaseSecond, releaseThird] = [library.hold(2), library.hold(3)]
    await player.startLoop(asset(1, 'music'))
    const starts = [player.startLoop(second), player.startLoop(third)]
    await settle()
    releaseSecond()
    await settle()
    expect(playing()).toEqual([2, 3])
    releaseThird()
    expect(await Promise.all(starts)).toEqual([true, true])
    expect(playing()).toEqual([3])
  })

  it('does not start twice', async () => {
    const rain = asset(1, 'ambience')
    expect(await Promise.all([player.startLoop(rain), player.startLoop(rain)])).toEqual([true, false])
    wait()
    expect(library.open.size).toBe(1)
  })

  it('never sounds when it is stopped while it loads', async () => {
    const rain = asset(1, 'ambience')
    const release = library.hold(1)
    const start = player.startLoop(rain)
    await settle()
    player.stopLoop(1)
    release()
    expect(await start).toBe(false)
    wait()
    expect(playing()).toEqual([])
    expect(library.open.size).toBe(0)
  })

  it('fades out, releases the file, and can start again before the end of the fade', async () => {
    const rain = asset(1, 'ambience')
    await player.startLoop(rain)
    wait()
    player.stopLoop(1)
    audio.advance(0.4)
    expect(volumes('ambientBus').some((level) => level > 0.3 && level < 0.7)).toBe(true)
    await player.startLoop(rain)
    wait()
    expect(playing()).toEqual([1])
    expect(library.open.size).toBe(1)
    player.stopLoop(1)
    wait()
    expect(library.open.size).toBe(0)
  })

  it('reports a file that cannot be read and stops being shown as playing', async () => {
    const missing = asset(1, 'ambience')
    library.files.delete(1)
    await expect(player.startLoop(missing)).rejects.toThrow()
    expect(playing()).toEqual([])
  })

  it('stops when the file becomes unreadable in the middle', async () => {
    await player.startLoop(asset(1, 'ambience'))
    const [element] = library.open
    element.dispatchEvent(new Event('error'))
    expect(playing()).toEqual([])
  })
})

describe('cut loops', () => {
  const cut = (item: Asset, start_ms: number, end_ms: number) => ({ ...item, start_ms, end_ms })

  it('repeats only the cut, from memory', async () => {
    await player.startLoop(cut(asset(1, 'music'), 2000, 5000))
    const [source] = buffers()
    expect(source).toMatchObject({ loop: true })
    expect(source.buffer!.duration).toBeCloseTo(3)
    expect(library.open.size).toBe(0)
  })

  it('crossfades into a new cut, and the old one goes on until the new one is ready', async () => {
    const music = asset(1, 'music')
    await player.startLoop(music)
    wait()
    const release = library.hold(1)
    player.applyTrim(cut(music, 1000, 4000))
    await settle()
    wait()
    expect(library.open.size).toBe(2) // the old stream and the new file, still opening
    release()
    await settle()
    wait()
    expect(library.open.size).toBe(0)
    expect(buffers()).toHaveLength(1)
    expect(playing()).toEqual([1])
  })

  it('keeps the old cut when the new one fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const music = asset(1, 'music')
    await player.startLoop(cut(music, 0, 3000))
    wait()
    library.files.delete(1)
    player.applyTrim(cut(music, 1000, 4000))
    await settle()
    wait()
    expect(playing()).toEqual([1])
    expect(buffers()).toHaveLength(1)
    player.stopLoop(1)
    wait()
    expect(buffers()).toEqual([])
  })
})

describe('effects', () => {
  const duckAfter = (seconds: number) => {
    audio.advance(seconds)
    return audio.level('ambientBus')
  }

  it.each([['sfx', 'sfxBus'], ['voice', 'voiceBus']] as const)('plays a %s once, over a lower ambience', async (type, bus) => {
    expect(await player.fire(asset(1, type, 2, { volume: 0.5 }))).toBe(true)
    expect(volumes(bus)).toEqual([0.5])
    expect(playing()).toEqual([1])
    expect(duckAfter(1.9)).toBeCloseTo(0.15)
    expect(duckAfter(1)).toBe(1)
    expect(playing()).toEqual([])
    expect(buffers()).toEqual([])
  })

  it('is on until its last copy ends', async () => {
    const shot = asset(1, 'sfx', 2)
    await player.fire(shot)
    audio.advance(1)
    await player.fire(shot)
    audio.advance(1.5)
    expect(playing()).toEqual([1])
    audio.advance(1)
    expect(playing()).toEqual([])
  })

  it('decodes a file once, and again only after its cut changes', async () => {
    const shot = asset(1, 'sfx', 2)
    await player.preload([shot, asset(2, 'sfx', 2)])
    await player.fire(shot)
    expect(library.decoded).toEqual([1, 2])
    await player.fire({ ...shot, start_ms: 1000 })
    expect(library.decoded).toEqual([1, 2, 1])
  })

  it('goes on with the preload after a file that cannot be read, and stops when told', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const [missing, second, third] = [1, 2, 3].map((id) => asset(id, 'sfx', 2))
    library.files.delete(1)
    const release = library.hold(2)
    const preload = player.preload([missing, second, third])
    await settle()
    player.cancelPreload()
    release()
    await preload
    expect(library.decoded).toEqual([2])
    await player.preload([missing, third])
    expect(library.decoded).toEqual([2, 3])
  })

  it('refuses a file over the limit without decoding it', async () => {
    await expect(player.fire(asset(1, 'sfx', 601))).rejects.toThrow('600 seconds')
    expect(library.decoded).toEqual([])
    expect(playing()).toEqual([])
    expect(audio.level('ambientBus')).toBe(1)
  })
})

describe('stopping', () => {
  it('silences everything at once and brings the ambience back', async () => {
    await player.startLoop(asset(1, 'ambience'))
    await player.fire(asset(2, 'sfx', 30))
    audio.advance(1)
    player.stopAll()
    audio.advance(0.05)
    expect(volumes('sfxBus')).toEqual([])
    wait()
    expect(playing()).toEqual([])
    expect(library.open.size).toBe(0)
    expect(buffers()).toEqual([])
    expect(audio.level('ambientBus')).toBe(1)
  })

  it('cancels an effect that is still loading', async () => {
    const shot = asset(1, 'sfx', 2)
    const release = library.hold(1)
    const fired = player.fire(shot)
    await settle()
    player.stopAll()
    release()
    expect(await fired).toBe(false)
    expect(buffers()).toEqual([])
    expect(audio.level('ambientBus')).toBe(1)
    // Only that request was cancelled
    expect(await player.fire(shot)).toBe(true)
  })

  it('holds the ambience down only until the last effect that is left', async () => {
    await player.fire(asset(1, 'sfx', 30))
    await player.fire(asset(2, 'sfx', 5))
    await player.fire(asset(3, 'sfx', 3))
    audio.advance(1)
    player.forget(1)
    audio.advance(3.9)
    expect(audio.level('ambientBus')).toBeCloseTo(0.15)
    audio.advance(1)
    expect(audio.level('ambientBus')).toBe(1)
  })

  it('brings the ambience back when the last effects are removed one right after the other', async () => {
    await player.fire(asset(1, 'sfx', 30))
    await player.fire(asset(2, 'sfx', 20))
    audio.advance(1)
    player.forget(1)
    player.forget(2)
    audio.advance(1)
    expect(audio.level('ambientBus')).toBe(1)
  })

  it('forgets one asset and leaves the others alone', async () => {
    const shot = asset(1, 'sfx', 10)
    await player.fire(shot)
    await player.fire(asset(2, 'sfx', 10))
    player.forget(1)
    audio.advance(0.1)
    expect(playing()).toEqual([2])
    await player.fire(shot)
    expect(library.decoded).toEqual([1, 2, 1])
  })
})

it('changes the volume of the loop and of every copy of that asset only', async () => {
  const shot = asset(1, 'sfx', 10)
  await player.fire(shot)
  await player.fire(shot)
  await player.fire(asset(2, 'sfx', 10, { volume: 0.9 }))
  player.setVolume(1, 0.2)
  audio.advance(1)
  expect(volumes('sfxBus')).toEqual([isAbout(0.2), isAbout(0.2), isAbout(0.9)])
})

it('tells its listeners with a new set only when something changes', async () => {
  const listener = vi.fn()
  const unsubscribe = player.subscribe(listener)
  const before = player.getPlayingIds()
  player.stopLoop(9)
  player.forget(9)
  expect(player.getPlayingIds()).toBe(before)
  expect(listener).not.toHaveBeenCalled()
  await player.fire(asset(1, 'sfx', 1))
  expect(player.getPlayingIds()).not.toBe(before)
  unsubscribe()
  listener.mockClear()
  audio.advance(2)
  expect(listener).not.toHaveBeenCalled()
})
