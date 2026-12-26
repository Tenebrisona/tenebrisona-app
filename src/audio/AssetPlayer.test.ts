import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeLibrary } from './testing/fake-media'
import { cutoffBetween, FakeBufferSource, FakeExternalSource, levelBetween } from './testing/fake-audio-context'
import type { FakeParam } from './testing/fake-audio-context'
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
    audio.advance(2.2)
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

  it('plays the introduction once, and repeats the rest from memory', async () => {
    await player.startLoop({ ...cut(asset(1, 'music'), 2000, 10_000), intro_end_ms: 5000 })
    const [source] = buffers()
    expect(source).toMatchObject({ loop: true, loopStart: 3, loopEnd: 8 })
    expect(source.buffer!.duration).toBe(8)
  })

  it('leaves the introduction out of a track of a playlist', async () => {
    await player.playTrack({ ...cut(asset(1, 'music'), 2000, 10_000), intro_end_ms: 5000 }, () => {})
    expect(buffers()[0]).toMatchObject({ loop: false, loopStart: 0 })
  })

  it('goes on from where it is when only the introduction changes', async () => {
    const music = cut(asset(1, 'music'), 2000, 10_000)
    await player.startLoop({ ...music, intro_end_ms: 5000 })
    audio.advance(12) // the first pass, and 4 of the 5 s after the introduction
    const starts = vi.spyOn(FakeBufferSource.prototype, 'start')
    player.applyTrim({ ...music, intro_end_ms: 4000 })
    await settle()
    expect(starts.mock.calls).toEqual([[0, expect.closeTo(7, 5)]])
    wait()
    expect(buffers()).toHaveLength(1)
    expect(buffers()[0]).toMatchObject({ loopStart: 2 })
    player.applyTrim({ ...music, start_ms: 1000, intro_end_ms: 4000 })
    await settle()
    expect(starts.mock.lastCall).toEqual([0, 0])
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

describe('how far a sound is', () => {
  const at = (id = 1) => player.getProgress(id)

  it('follows an effect to its end, without telling anyone', async () => {
    expect(at()).toBeNull()
    await player.fire(asset(1, 'sfx', 4))
    const listener = vi.fn()
    player.subscribe(listener)
    expect(at()).toBeCloseTo(0)
    audio.advance(1)
    expect(at()).toBeCloseTo(0.25)
    audio.advance(2)
    expect(at()).toBeCloseTo(0.75)
    expect(listener).not.toHaveBeenCalled()
    audio.advance(1.5)
    expect(at()).toBeNull()
  })

  it('starts again with each copy, and goes back to the one that is left', async () => {
    const shot = asset(1, 'sfx', 4)
    await player.fire(shot)
    audio.advance(2)
    await player.fire(shot)
    expect(at()).toBeCloseTo(0)
    audio.advance(1)
    expect(at()).toBeCloseTo(0.25)
    await player.fire(shot, { at: audio.ctx.currentTime + 2 })
    // The one of a scene that is not heard yet does not take the place of the one that is
    expect(at()).toBeCloseTo(0.25)
    audio.advance(2.5)
    expect(at()).toBeCloseTo(0.125)
    player.stopEffect(1)
    expect(at()).toBeNull()
  })

  it('counts the cut and the speed of an effect', async () => {
    await player.fire(asset(1, 'sfx', 10, { start_ms: 2000, end_ms: 6000, pitch_semitones: 12 }))
    audio.advance(1)
    expect(at()).toBeCloseTo(0.5)
  })

  it('follows a track of a playlist to its end', async () => {
    await player.playTrack(asset(1, 'music', 60, { start_ms: 2000, end_ms: 12_000 }), () => {})
    expect(at()).toBeCloseTo(0)
    audio.advance(2.5)
    expect(at()).toBeCloseTo(0.25)
    audio.advance(5)
    expect(at()).toBeCloseTo(0.75)
  })

  it('is over when the next track comes in, and not at the end of the file', async () => {
    const track = asset(1, 'music', 60, { start_ms: 2000, end_ms: 12_000 })
    await player.playTrack(track, () => {}, { crossfadeMs: 2000, onApproachingEnd: () => {} })
    audio.advance(4)
    expect(at()).toBeCloseTo(0.5)
    audio.advance(4)
    expect(at()).toBeCloseTo(1)
    audio.advance(1)
    expect(at()).toBe(1)
  })

  it('goes around with each pass of a loop, inside its cut', async () => {
    await player.startLoop(asset(1, 'ambience', 60, { start_ms: 2000, end_ms: 10_000 }))
    audio.advance(2)
    expect(at()).toBeCloseTo(0.25)
    audio.advance(4)
    expect(at()).toBeCloseTo(0.75)
    audio.advance(4)
    expect(at()).toBeCloseTo(0.25)
    player.stopLoop(1)
    expect(at()).toBeNull()
  })

  it('gives the introduction a turn of its own, and then only repeats the rest', async () => {
    await player.startLoop(asset(1, 'music', 60, { start_ms: 2000, end_ms: 10_000, intro_end_ms: 6000 }))
    audio.advance(1)
    expect(at()).toBeCloseTo(0.25)
    audio.advance(4)
    expect(at()).toBeCloseTo(0.25)
    audio.advance(2)
    expect(at()).toBeCloseTo(0.75)
    // Back to the end of the introduction
    audio.advance(2)
    expect(at()).toBeCloseTo(0.25)
  })

  it('keeps following the old cut of a loop while the new one loads', async () => {
    const rain = asset(1, 'ambience', 60, { end_ms: 10_000 })
    await player.startLoop(rain)
    audio.advance(5)
    const release = library.hold(1)
    player.applyTrim({ ...rain, end_ms: 20_000 })
    await settle()
    expect(at()).toBeCloseTo(0.5)
    release()
    await settle()
    expect(at()).toBeCloseTo(0)
  })

  it('has nothing to tell while a loop loads', async () => {
    const rain = asset(1, 'ambience', 60, { end_ms: 10_000 })
    const release = library.hold(1)
    const start = player.startLoop(rain)
    await settle()
    expect(at()).toBeNull()
    release()
    await start
    expect(at()).toBeCloseTo(0)
    // Also when the library never knew how long the file is
    expect(rain.duration_ms).toBeNull()
    audio.advance(2.5)
    expect(at()).toBeCloseTo(0.25)
  })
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

describe('the sound of each asset', () => {
  const shot = (changes: Partial<Asset> = {}, duration = 10) => asset(1, 'sfx', duration, changes)
  const cut = { start_ms: 1000, end_ms: 5000 }
  /** One for each stream, which has two elements. */
  const streams = () => volumes('ambientBus').filter((_, i) => i % 2 === 0)
  const speeds = () => buffers().map((source) => source.playbackRate.value)

  it('fades a loop in from its start, and out when it is stopped', async () => {
    await player.startLoop(asset(1, 'ambience', 60, { fade_in_ms: 4000, fade_out_ms: 10_000 }))
    audio.advance(2)
    expect(streams()).toEqual([expect.closeTo(0.5, 1)])
    audio.advance(3)
    expect(streams()).toEqual([isAbout(1)])
    player.stopLoop(1)
    expect(playing()).toEqual([])
    audio.advance(5)
    expect(streams()).toEqual([expect.closeTo(0.5, 1)])
    audio.advance(6)
    expect(library.open.size).toBe(0)
  })

  it('does not fade a loop again on each turn, nor when its cut changes', async () => {
    const loop = asset(1, 'ambience', 60, { ...cut, fade_in_ms: 1000, fade_out_ms: 1000 })
    await player.startLoop(loop)
    audio.advance(2)
    for (let i = 0; i < 40; i++) {
      audio.advance(0.2)
      expect(volumes('ambientBus')).toEqual([isAbout(1)])
    }
    player.applyTrim({ ...loop, end_ms: 4000, fade_in_ms: 20_000 })
    await settle()
    wait()
    expect(volumes('ambientBus')).toEqual([isAbout(1)])
  })

  it('stops everything fast, however long the fades are, also the ones under way', async () => {
    await player.startLoop(asset(1, 'ambience', 60, { fade_out_ms: 30_000 }))
    await player.startLoop(asset(2, 'ambience', 60, { fade_out_ms: 30_000 }))
    await player.fire(asset(3, 'sfx', 60, { fade_out_ms: 30_000, retrigger_mode: 'toggle' }))
    await player.fire(asset(3, 'sfx', 60, { fade_out_ms: 30_000, retrigger_mode: 'toggle' }))
    wait()
    player.stopLoop(1)
    audio.advance(1)
    expect(streams()).toHaveLength(2)
    expect(volumes('sfxBus')).toHaveLength(1)
    player.stopAll()
    audio.advance(0.05)
    expect(volumes('sfxBus')).toEqual([])
    audio.advance(1)
    expect(streams()).toEqual([])
    expect(library.open.size).toBe(0)
  })

  it('does not hear a loop twice when it comes back during a long fade', async () => {
    const loop = asset(1, 'ambience', 60, { fade_out_ms: 30_000 })
    await player.startLoop(loop)
    wait()
    player.stopLoop(1)
    await player.startLoop(loop)
    wait()
    expect(streams()).toEqual([isAbout(1)])
    expect(library.open.size).toBe(1)
  })

  it('fades a track out before its own end, which comes sooner at a higher pitch', async () => {
    const onDone = vi.fn()
    const track = asset(1, 'music', 60, { start_ms: 0, end_ms: 20_000, pitch_semitones: 12, fade_out_ms: 4000 })
    await player.playTrack(track, onDone)
    audio.advance(5.9)
    expect(volumes('ambientBus')).toEqual([isAbout(1)])
    audio.advance(2.1)
    expect(volumes('ambientBus')).toEqual([expect.closeTo(0.5, 1)])
    audio.advance(1.9)
    expect(onDone).not.toHaveBeenCalled()
    audio.advance(0.2)
    expect(onDone.mock.calls).toEqual([['ended']])
  })

  it('fades an effect in and out, and counts its speed in the end and in the ducking', async () => {
    await player.fire(shot({ pitch_semitones: -12, fade_in_ms: 2000, fade_out_ms: 2000 }))
    audio.advance(1)
    expect(volumes('sfxBus')).toEqual([isAbout(0.5)])
    audio.advance(18)
    expect(volumes('sfxBus')).toEqual([isAbout(0.5)])
    expect(audio.level('ambientBus')).toBeCloseTo(0.15)
    audio.advance(2)
    expect(audio.level('ambientBus')).toBe(1)
    expect(playing()).toEqual([])
  })

  it('draws the pitch and the volume of each shot, from the source it is given', async () => {
    const item = shot({ volume: 0.5, pitch_jitter_cents: 100, volume_jitter_db: 6 })
    for (const drawn of [0, 0.5, 1]) await player.fire(item, { random: () => drawn })
    expect(speeds()).toEqual([isAbout(2 ** (-1 / 12)), 1, isAbout(2 ** (1 / 12))])
    expect(volumes('sfxBus')).toEqual([isAbout(0.251), 0.5, isAbout(0.998)])
    player.setVolume(1, 1)
    audio.advance(1)
    // Louder than the top is not possible, and the quiet one is still quieter
    expect(volumes('sfxBus')).toEqual([isAbout(0.501), isAbout(1), isAbout(1)])
  })

  it('draws the side of each shot, and keeps it when the sound is saved', async () => {
    const sides = () => audio.ctx.nodes.flatMap((node) => ('pan' in node ? [(node.pan as FakeParam).value] : []))
    const item = shot({ pan: 0.5, pan_jitter: 0.4 })
    for (const drawn of [0, 0.5, 1]) await player.fire(item, { random: () => drawn })
    expect(sides()).toEqual([isAbout(0.1), 0.5, isAbout(0.9)])
    player.applySound({ ...item, pan: 0 })
    audio.advance(0.1)
    expect(sides()).toEqual([isAbout(-0.4), 0, isAbout(0.4)])
  })

  it('leaves the jitter out of loops', async () => {
    await player.startLoop(asset(1, 'ambience', 60, { ...cut, pitch_jitter_cents: 300, volume_jitter_db: 12, pan_jitter: 1 }))
    wait()
    expect(speeds()).toEqual([1])
    expect(volumes('ambientBus')).toEqual([isAbout(1)])
  })

  it('draws an effect of a playlist once, and keeps it when its sound or its volume changes', async () => {
    const side = () => audio.ctx.nodes.flatMap((node) => ('pan' in node ? [(node.pan as FakeParam).value] : []))
    const item = asset(1, 'sfx', 20, { ...cut, volume: 0.5, pitch_jitter_cents: 100, volume_jitter_db: 6, pan_jitter: 0.4 })
    await player.playTrack(item, () => {}, { random: () => 1 })
    audio.advance(0.6)
    expect(speeds()).toEqual([isAbout(2 ** (1 / 12))])
    // A panner on a side also takes a little from the level
    expect(volumes('sfxBus')).toEqual([isAbout(0.998 * (1 + Math.sin(0.2 * Math.PI)) ** -0.25)])
    expect(side()).toEqual([isAbout(0.4)])
    player.setVolume(1, 0.25)
    player.applySound({ ...item, volume: 0.25, pitch_semitones: 12, pan: 0.2 })
    audio.advance(0.6)
    expect(speeds()).toEqual([isAbout(2 ** (13 / 12))])
    expect(volumes('sfxBus')).toEqual([isAbout(0.499 * (1 + Math.sin(0.3 * Math.PI)) ** -0.25)])
    expect(side()).toEqual([isAbout(0.6)])
  })

  it('leaves the jitter out of a music in a playlist', async () => {
    await player.playTrack(asset(1, 'music', 60, { ...cut, pitch_jitter_cents: 300, volume_jitter_db: 12 }), () => {}, { random: () => 0 })
    wait()
    expect(speeds()).toEqual([1])
    expect(volumes('ambientBus')).toEqual([isAbout(1)])
  })

  it('leaves the music alone when told to, and other effects still lower it', async () => {
    await player.fire(shot({ duck_ambient: 0 }))
    audio.advance(0.5)
    expect(audio.level('ambientBus')).toBe(1)
    await player.fire(asset(2, 'sfx', 2))
    audio.advance(0.5)
    expect(audio.level('ambientBus')).toBeCloseTo(0.15)
    player.forget(2)
    audio.advance(1)
    // The quiet one still plays, and does not hold it down
    expect(playing()).toEqual([1])
    expect(audio.level('ambientBus')).toBe(1)
  })

  describe('fired again', () => {
    it('adds up by default', async () => {
      await player.fire(shot())
      await player.fire(shot())
      expect(volumes('sfxBus')).toHaveLength(2)
    })

    it('starts again, and the last one is gone in 30 ms', async () => {
      const item = shot({ retrigger_mode: 'restart', fade_out_ms: 5000 })
      await player.fire(item)
      audio.advance(1)
      expect(await player.fire(item)).toBe(true)
      expect(volumes('sfxBus')).toHaveLength(2)
      audio.advance(0.03)
      expect(volumes('sfxBus')).toHaveLength(1)
      expect(audio.level('ambientBus')).toBeCloseTo(0.15)
    })

    it('plays only the last of two restarts that were still loading', async () => {
      const item = shot({ retrigger_mode: 'restart' })
      const release = library.hold(1)
      const shots = [player.fire(item), player.fire(item)]
      await settle()
      release()
      expect(await Promise.all(shots)).toEqual([false, true])
      expect(buffers()).toHaveLength(1)
    })

    it('stops on the second shot, and the third plays', async () => {
      const item = shot({ retrigger_mode: 'toggle' })
      expect(await player.fire(item)).toBe(true)
      audio.advance(1)
      expect(await player.fire(item)).toBe(false)
      expect(playing()).toEqual([])
      audio.advance(0.05)
      expect(volumes('sfxBus')).toEqual([])
      expect(await player.fire(item)).toBe(true)
      expect(playing()).toEqual([1])
    })

    it('gives up a toggle that is still loading', async () => {
      const item = shot({ retrigger_mode: 'toggle' })
      const release = library.hold(1)
      const first = player.fire(item)
      await settle()
      expect(await player.fire(item)).toBe(false)
      release()
      expect(await first).toBe(false)
      expect(buffers()).toEqual([])
      expect(await player.fire(item)).toBe(true)
    })

    it('always plays in a scene, in place of the copy that is on', async () => {
      const item = shot({ retrigger_mode: 'toggle' })
      await player.fire(item)
      audio.advance(1)
      expect(await player.fire(item, { at: audio.ctx.currentTime })).toBe(true)
      audio.advance(0.05)
      expect(volumes('sfxBus')).toHaveLength(1)
      expect(playing()).toEqual([1])
    })

    it('does not let a shot by hand give up one of a scene that is loading', async () => {
      const item = shot({ retrigger_mode: 'restart' })
      const release = library.hold(1)
      const shots = [player.fire(item, { at: 0 }), player.fire(item)]
      await settle()
      release()
      expect(await Promise.all(shots)).toEqual([true, true])
      audio.advance(0.05)
      expect(volumes('sfxBus')).toHaveLength(1)
    })
  })

  describe('saved while it plays', () => {
    it('reaches a loop from memory without starting it again', async () => {
      const loop = asset(1, 'ambience', 60, cut)
      await player.startLoop(loop)
      wait()
      const [source] = buffers()
      player.applySound({ ...loop, pitch_semitones: 12, pan: 1 })
      await settle()
      expect(source.playbackRate.value).toBe(1)
      audio.advance(0.1)
      expect(source.playbackRate.value).toBe(2)
      wait()
      expect(buffers()).toEqual([source])
      expect(volumes('ambientBus')).toEqual([isAbout(2 ** -0.25)])
    })

    it('keeps the elements of a stream when only its filter changes, and crossfades when its speed does', async () => {
      const loop = asset(1, 'ambience')
      await player.startLoop(loop)
      wait()
      const [element] = library.open
      player.applySound({ ...loop, filter_type: 'lowpass' })
      await settle()
      wait()
      expect([...library.open]).toEqual([element])
      element.currentTime = 20
      player.applySound({ ...loop, filter_type: 'lowpass', pitch_semitones: 12 })
      await settle()
      wait()
      expect(library.open.size).toBe(1)
      const [next] = library.open
      expect(next).not.toBe(element)
      expect(next.currentTime).toBeGreaterThan(19)
      expect(streams()).toEqual([isAbout(1)])
      expect(playing()).toEqual([1])
    })

    it('reaches the shots that sound, with their ducking', async () => {
      const item = shot()
      await player.fire(item)
      audio.advance(1)
      player.applySound({ ...item, duck_ambient: 0 })
      audio.advance(1)
      expect(audio.level('ambientBus')).toBe(1)
      player.applySound({ ...item, duck_ambient: 1, pitch_semitones: 12 })
      audio.advance(1)
      expect(audio.level('ambientBus')).toBeCloseTo(0.15)
      // 8 s of the file were left, which take 4 s
      audio.advance(4)
      expect(audio.level('ambientBus')).toBe(1)
    })

    it('does nothing to a sound that is off', () => {
      player.applySound(shot({ pitch_semitones: 3 }))
      expect(playing()).toEqual([])
    })
  })
})

describe('the layers of one music', () => {
  let clock: InstanceType<typeof import('./StemClock').StemClock>
  beforeEach(async () => {
    clock = new (await import('./StemClock')).StemClock()
  })
  const start = (item: Asset, gain = 1) => player.startLoop(item, { gain, fade: 1, stems: clock })
  /** Where each decoded layer is in its file now, in seconds, by order of start. */
  const positions = () => buffers().filter((source) => levelBetween(source, audio.bus.ambientBus) >= 0).map((source) => {
    const { startedAt, offset, buffer, loopStart, loopEnd } = source as FakeBufferSource
    const position = offset + audio.ctx.currentTime - startedAt!
    const end = loopEnd || buffer!.duration
    return position < end ? position : loopStart + ((position - end) % (end - loopStart))
  })
  const isSame = (values: number[]) => expect(Math.max(...values) - Math.min(...values)).toBeLessThan(1e-6)

  it('play together from the same sample, heard or not', async () => {
    await Promise.all([start(asset(1, 'music')), start(asset(2, 'music'), 0.5), start(asset(3, 'music'), 0)])
    wait()
    expect(new Set(buffers().map(({ startedAt }) => startedAt)).size).toBe(1)
    expect(volumes('ambientBus')).toEqual([isAbout(1), isAbout(0.5)])
    // The silent one is ready, and does not count as playing
    expect(player.stemsOf(clock)).toEqual([1, 2, 3])
    expect(playing()).toEqual([1, 2])
    audio.advance(100)
    expect(positions()).toHaveLength(3)
    isSame(positions())
  })

  it('wait for the slowest file, and one that breaks holds nobody', async () => {
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {})
    const release = library.hold(asset(1, 'music').id)
    const broken = { ...asset(3, 'music') }
    library.files.delete(3)
    const starts = [start({ ...asset(2, 'music') }), start({ ...NEW_ASSET, id: 1, type: 'music', title: 'x', file_path: 'x' }), start(broken).catch(() => 'broken')]
    await settle()
    expect(buffers()).toHaveLength(0)
    release()
    expect(await Promise.all(starts)).toEqual([true, true, 'broken'])
    expect(buffers()).toHaveLength(2)
    isSame(positions())
    warn.mockRestore()
  })

  it('come in step when they are late, at whatever pass the others are', async () => {
    await start(asset(1, 'music', 10))
    audio.advance(33.3)
    await start(asset(2, 'music', 10), 0)
    expect(positions()).toHaveLength(2)
    // It is scheduled a moment ahead
    audio.advance(0.1)
    isSame(positions())
  })

  it('open and close without starting again', async () => {
    await Promise.all([start(asset(1, 'music')), start(asset(2, 'music'), 0)])
    wait()
    const before = buffers()
    player.setLoopGain(1, 0, 2)
    player.setLoopGain(2, 1, 2)
    audio.advance(1)
    expect(volumes('ambientBus')).toEqual([isAbout(0.5), isAbout(0.5)])
    audio.advance(1.1)
    expect(volumes('ambientBus')).toEqual([isAbout(1)])
    expect(playing()).toEqual([2])
    expect(buffers()).toEqual(before)
  })

  it('are cut to the shortest when only the padding of the file differs', async () => {
    await Promise.all([start(asset(1, 'music', 10)), start(asset(2, 'music', 10.05)), start(asset(3, 'music', 14))])
    expect(buffers().map((source) => (source as FakeBufferSource).buffer!.duration)).toEqual([10, 10, 14])
  })

  it('give their place to another music, and take the place of one', async () => {
    await player.startLoop(asset(9, 'music'))
    const starts = Promise.all([start(asset(1, 'music')), start(asset(2, 'music'), 0)])
    await settle()
    audio.advance(0.5)
    expect(await starts).toEqual([true, true])
    wait()
    expect(playing()).toEqual([1])
    await player.startLoop(asset(9, 'music'))
    audio.advance(3) // A change takes 2 s
    expect(playing()).toEqual([9])
    expect(player.stemsOf(clock)).toEqual([])
    expect(buffers()).toEqual([])
  })

  describe('over another music', () => {
    const old = (changes: Partial<Asset> = {}) => asset(9, 'music', 60, { start_ms: 0, end_ms: 50_000, bpm: 120, time_signature: '4/4', key: 'Am', ...changes })
    const levels = () => buffers().map((source) => levelBetween(source, audio.bus.ambientBus))
    const HALF = Math.SQRT1_2

    it('come in together on its next bar, with the loudness of one', async () => {
      await player.startLoop(old())
      audio.advance(9.2) // The bar is at 10 s
      const starts = Promise.all([start(asset(1, 'music')), start(asset(2, 'music'), 0)])
      await settle()
      const [, one, two] = buffers()
      expect([one.startedAt, two.startedAt]).toEqual([expect.closeTo(10), one.startedAt])
      audio.advance(0.7)
      expect(levels()).toEqual([isAbout(1), 0, 0])
      audio.advance(0.6) // The middle of the change of 1 s
      expect(await starts).toEqual([true, true])
      expect(levels()).toEqual([isAbout(HALF), isAbout(HALF), 0])
      expect(playing()).toEqual([1])
      audio.advance(1)
      expect(levels()).toEqual([isAbout(1), 0])
    })

    it('never change their speed, and take the key of the first one that is heard', async () => {
      await player.startLoop(old({ bpm: 100 }))
      audio.advance(9)
      const starts = Promise.all([start(asset(1, 'music', 60, { key: 'F#', bpm: 98 }), 0), start(asset(2, 'music', 60, { key: 'C', bpm: 98 }))])
      await settle()
      audio.advance(1)
      await starts
      expect(buffers().map(({ playbackRate }) => playbackRate.value)).toEqual([1, 1, 1])
      // Am and C fit: no veil
      expect(buffers().map((source) => cutoffBetween(source, audio.bus.ambientBus))).toEqual([4000, 4000, 4000])
    })

    it('bring it back only when the last of them is given up before the bar', async () => {
      await player.startLoop(old())
      audio.advance(9.2)
      const starts = Promise.all([start(asset(1, 'music')), start(asset(2, 'music'))])
      await settle()
      player.cutLoop(1)
      audio.advance(0.3)
      player.cutLoop(2)
      expect(await starts).toEqual([false, false])
      audio.advance(3)
      expect(playing()).toEqual([9])
      expect(levels()).toEqual([isAbout(1)])
    })

    it('let it go on leaving when one of them is stopped in the middle of the change', async () => {
      await player.startLoop(old())
      audio.advance(9.2)
      const starts = Promise.all([start(asset(1, 'music')), start(asset(2, 'music'))])
      await settle()
      audio.advance(1.3)
      await starts
      player.cutLoop(1)
      audio.advance(0.1)
      expect(levels()[0]).toBeGreaterThan(0.5)
      player.cutLoop(2)
      audio.advance(0.05)
      expect(levels().filter((level) => level > 0)).toEqual([])
    })
  })

  it('become a music of its own when the Keeper starts one of them', async () => {
    const own = asset(2, 'music')
    await Promise.all([start(asset(1, 'music')), start(own, 0)])
    wait()
    expect(await player.startLoop(own)).toBe(true)
    wait()
    expect(playing()).toEqual([2])
    expect(player.stemsOf(clock)).toEqual([])
    player.stopStems()
    expect(playing()).toEqual([2])
  })

  it('stay in step after a new cut or another speed', async () => {
    const [one, two] = [asset(1, 'music', 20), asset(2, 'music', 20)]
    await Promise.all([start(one), start(two)])
    audio.advance(27)
    player.applyTrim({ ...two, volume: 0.5, intro_end_ms: 0, end_ms: 20_000, start_ms: 0 })
    await settle()
    wait()
    isSame(positions())
    player.applySound({ ...one, pitch_semitones: 12 })
    await settle()
    wait()
    const [, fast] = buffers() as FakeBufferSource[]
    // 0.3 s of lead: at twice the speed, twice as far from the same start
    const elapsed = (fast.startedAt! - 0.3) * 2
    expect(fast.offset).toBeCloseTo(elapsed % 20, 5)
  })

  it('leave nothing behind when everything stops, also while they load', async () => {
    await Promise.all([start(asset(1, 'music')), start(asset(2, 'music'), 0)])
    const release = library.hold(asset(3, 'music').id)
    void start({ ...NEW_ASSET, id: 3, type: 'music', title: 'x', file_path: 'x' })
    player.stopAll()
    wait()
    release()
    await settle()
    expect(buffers()).toEqual([])
    expect(audio.playingOn('ambientBus')).toEqual([])
    expect(library.open.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('from one music to another', () => {
  /** From memory, so that its place in the file is known. */
  const music = (id: number, changes: Partial<Asset> = {}, seconds = 50) => asset(id, 'music', 60, { start_ms: 0, end_ms: seconds * 1000, ...changes })
  const levels = () => buffers().map((source) => levelBetween(source, audio.bus.ambientBus))
  const cutoffs = () => buffers().map((source) => cutoffBetween(source, audio.bus.ambientBus))
  const HALF = Math.SQRT1_2
  /** Half the sample rate, where the filter lets everything through. */
  const OPEN = 4000

  it('opens the new one at the click, and lets it in on the next bar', async () => {
    await player.startLoop(music(1, { bpm: 120, time_signature: '4/4' }))
    audio.advance(9.2) // The bar is at 10 s
    const done = player.startLoop(music(2))
    await settle()
    expect(library.decoded).toEqual([1, 2])
    expect(buffers()[1].startedAt).toBeCloseTo(10)
    audio.advance(0.75)
    expect(levels()).toEqual([isAbout(1), 0])
    expect(playing()).toEqual([1, 2])
    audio.advance(1.05) // The middle of 2 s
    await settle()
    expect(await done).toBe(true)
    expect(playing()).toEqual([2])
    expect(levels()).toEqual([isAbout(HALF), isAbout(HALF)])
    audio.advance(2)
    expect(levels()).toEqual([isAbout(1)])
  })

  it('goes back to the first one when the second is stopped before its bar', async () => {
    await player.startLoop(music(1, { bpm: 120, key: 'Cm' }))
    audio.advance(9.2)
    const done = player.startLoop(music(2, { key: 'F#m' }))
    await settle()
    audio.advance(0.3)
    player.cutLoop(2)
    expect(await done).toBe(false)
    audio.advance(3)
    expect(playing()).toEqual([1])
    expect(levels()).toEqual([isAbout(1)])
    expect(cutoffs()).toEqual([OPEN])
  })

  it('lets the last of three win, and none is left behind', async () => {
    await player.startLoop(music(1, { bpm: 120 }))
    audio.advance(9.2)
    const starts = [player.startLoop(music(2))]
    await settle()
    audio.advance(0.1)
    starts.push(player.startLoop(music(3)))
    await settle()
    audio.advance(1)
    await settle()
    audio.advance(3)
    expect(await Promise.all(starts)).toEqual([false, true])
    expect(playing()).toEqual([3])
    expect(levels()).toEqual([isAbout(1)])
  })

  it.each([['no tempo', { bpm: null }], ['a free time', { bpm: 120, time_signature: 'free' as const }]])('does not wait after a music with %s', async (_name, changes) => {
    await player.startLoop(music(1, changes))
    audio.advance(9.2)
    expect(await player.startLoop(music(2))).toBe(true)
    expect(playing()).toEqual([2])
  })

  it('changes at once when told not to wait', async () => {
    await player.startLoop(music(1, { bpm: 120 }))
    audio.advance(9.2)
    expect(await player.startLoop(music(2), { fade: 0.6, sync: false })).toBe(true)
    audio.advance(0.3)
    expect(levels()).toEqual([isAbout(HALF), isAbout(HALF)])
  })

  it('closes the old one before the new one opens when their keys clash', async () => {
    await player.startLoop(music(1, { key: 'Cm' }))
    audio.advance(5)
    await player.startLoop(music(2, { key: 'F#m' }), { fade: 4 })
    audio.advance(1)
    expect(cutoffs()).toEqual([expect.closeTo(Math.sqrt(4000 * 260), 0), 550])
    audio.advance(1)
    expect(cutoffs()).toEqual([expect.closeTo(260, 0), expect.closeTo(550, 0)])
    // One of them is always heard
    const [old, next] = levels()
    expect(old ** 2 + next ** 2).toBeGreaterThan(0.7)
    audio.advance(1)
    expect(cutoffs()[1]).toBeGreaterThan(1400)
    audio.advance(2)
    expect(cutoffs()).toEqual([OPEN])
    expect(levels()).toEqual([isAbout(1)])
  })

  it('has no filter between keys that fit', async () => {
    await player.startLoop(music(1, { key: 'Am' }))
    audio.advance(5)
    await player.startLoop(music(2, { key: 'C' }))
    audio.advance(1)
    expect(cutoffs()).toEqual([OPEN, OPEN])
  })

  it('plays the new one at the tempo of the old one while both are heard, and then at its own', async () => {
    await player.startLoop(music(1, { key: 'Am', bpm: 100 }))
    audio.advance(4.8)
    await player.startLoop(music(2, { key: 'C', bpm: 98 }))
    audio.advance(1)
    const [, next] = buffers()
    expect(next.playbackRate.value).toBeCloseTo(100 / 98)
    audio.advance(3.5) // The change, and part of the two bars
    expect(next.playbackRate.value).toBeGreaterThan(1)
    expect(next.playbackRate.value).toBeLessThan(100 / 98)
    audio.advance(5)
    expect(next.playbackRate.value).toBe(1)
  })

  it.each([
    ['before the bar', 0.3],
    ['in the middle of the change', 1.8]
  ])('is cut in 50 ms by "stop everything", %s', async (_name, seconds) => {
    await player.startLoop(music(1, { bpm: 120, key: 'Cm', fade_out_ms: 8000 }))
    audio.advance(9.2)
    void player.startLoop(music(2, { key: 'F#m' }))
    await settle()
    audio.advance(seconds)
    await settle()
    player.stopAll()
    audio.advance(0.05)
    expect(levels().filter((level) => level > 0)).toEqual([])
    expect(playing()).toEqual([])
    wait()
    expect(buffers()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cuts one sound in 50 ms when the Keeper stops it, unless it has a fade of its own', async () => {
    await player.startLoop(music(1, { bpm: 120 }))
    audio.advance(1.3)
    player.cutLoop(1)
    audio.advance(0.05)
    expect(levels()).toEqual([0])
    await player.startLoop(asset(2, 'ambience', 60, { end_ms: 50_000, fade_out_ms: 2000 }))
    wait()
    player.cutLoop(2)
    audio.advance(1)
    expect(levels()).toEqual([isAbout(0.5)])
  })

  it('takes both away in 50 ms when the new one is stopped in the middle of the change', async () => {
    await player.startLoop(music(1))
    audio.advance(5)
    await player.startLoop(music(2), { fade: 10 })
    audio.advance(5)
    expect(levels()).toEqual([isAbout(HALF), isAbout(HALF)])
    player.cutLoop(2)
    audio.advance(0.05)
    expect(levels()).toEqual([0, 0])
  })

  it('also takes away the ones that two changes in a row left behind', async () => {
    for (const id of [1, 2, 3]) {
      await player.startLoop(music(id), { fade: 10 })
      audio.advance(2)
    }
    player.stopLoop(3, 0.05)
    audio.advance(0.06)
    expect(levels().every((level) => level === 0)).toBe(true)
  })

  it('shortens the fade of what was stopped, and not of what leaves for a music that goes on', async () => {
    await player.startLoop(music(1))
    await player.startLoop(asset(3, 'ambience', 60, { end_ms: 50_000 }))
    audio.advance(5)
    await player.startLoop(music(2), { fade: 10 })
    player.stopLoop(3, 10)
    audio.advance(5)
    player.hurryStopped(0.05)
    audio.advance(0.05)
    const [old, ambience, next] = levels()
    expect(ambience).toBe(0)
    expect(old ** 2 + next ** 2).toBeCloseTo(1, 2)
  })

  it('changes a sound that is leaving only if it comes back', async () => {
    const first = music(1, { bpm: 120 })
    await player.startLoop(first)
    audio.advance(9.2)
    const done = player.startLoop(music(2))
    await settle()
    player.applyTrim({ ...first, start_ms: 1000 })
    await settle()
    expect(buffers()).toHaveLength(2)
    audio.advance(4)
    await done
    expect(playing()).toEqual([2])
    // And now the second is given up
    await player.startLoop(music(3, { bpm: 120 }))
    audio.advance(9.2)
    void player.startLoop(music(4))
    await settle()
    player.applyTrim(music(3, { bpm: 120, start_ms: 1000 }))
    player.cutLoop(4)
    await settle()
    audio.advance(3)
    await settle()
    expect(playing()).toEqual([3])
    expect(levels()).toEqual([isAbout(1)])
  })

  it('still tells who asked for it when it changes while it waits for the bar', async () => {
    const onHeard = vi.fn()
    const onDone = vi.fn()
    await player.startLoop(music(1, { bpm: 120 }))
    audio.advance(9.2)
    void player.playTrack(music(2), onDone, { after: 1, onHeard })
    await settle()
    player.applyTrim(music(2, { start_ms: 1000 }))
    await settle()
    expect(onHeard).not.toHaveBeenCalled()
    audio.advance(4)
    await settle()
    audio.advance(0.2)
    expect(onHeard).toHaveBeenCalledOnce()
    expect(onDone).not.toHaveBeenCalled()
    expect(playing()).toEqual([2])
    expect(levels()).toEqual([isAbout(1)])
  })

  describe('at the end of a track', () => {
    const next = vi.fn()
    beforeEach(() => next.mockReset())
    const track = (item: Asset, options = {}) => {
      const onDone = vi.fn()
      void player.playTrack(item, onDone, { crossfadeMs: 3000, onApproachingEnd: next, ...options })
      return onDone
    }

    it('asks for the next one in time, and starts it on the last bars', async () => {
      const onDone = track(music(1, { bpm: 90, fade_out_ms: 1000 }, 32)) // 12 bars of 2.67 s
      await settle()
      audio.advance(26.3)
      expect(next).not.toHaveBeenCalled()
      audio.advance(0.1)
      expect(next).toHaveBeenCalledOnce()
      track(music(2), { after: 1, isAtEnd: true })
      await settle()
      expect(buffers()[1].startedAt).toBeCloseTo((60 / 90) * 44)
      audio.advance(2.9)
      expect(levels()).toEqual([isAbout(1), 0])
      audio.advance(1.4)
      await settle()
      // Its own fade does not make a hole
      const [old, new_] = levels()
      expect(old ** 2 + new_ ** 2).toBeCloseTo(1, 2)
      expect(onDone.mock.calls).toEqual([['stopped']])
      audio.advance(2)
      expect(playing()).toEqual([2])
    })

    it('asks for nothing while a short one still waits for the bar', async () => {
      await player.startLoop(music(1, { bpm: 120 }))
      audio.advance(9.2)
      track(music(2, {}, 4), { after: 1 })
      await settle()
      audio.advance(0.5)
      expect(next).not.toHaveBeenCalled()
      audio.advance(0.5)
      await settle()
      audio.advance(0.1)
      expect(next).toHaveBeenCalledOnce()
    })

    it('says only once that it stopped, with another one on the way', async () => {
      const first = track(music(1, { bpm: 120 }))
      await settle()
      audio.advance(9.2)
      const second = track(music(2), { after: 1 })
      await settle()
      first.mockImplementation(() => player.cutLoop(2))
      player.stopAll()
      expect(first).toHaveBeenCalledOnce()
      expect(second).toHaveBeenCalledOnce()
    })

    it('does not overlap in a dry cut', async () => {
      const onDone = track(music(1, {}, 10), { crossfadeMs: 0 })
      await settle()
      audio.advance(10.1)
      expect(next).not.toHaveBeenCalled()
      expect(onDone.mock.calls).toEqual([['ended']])
    })

    it('repeats the only track from memory, until its pass is asked to be the last', async () => {
      const onDone = track(music(1, { duration_ms: 60_000 }, 10), { isEndless: true })
      await settle()
      audio.advance(23)
      expect(library.decoded).toEqual([1])
      expect(next).not.toHaveBeenCalled()
      expect(player.finishPass(1)).toBe(true)
      audio.advance(1.1)
      expect(next).toHaveBeenCalledOnce()
      audio.advance(5.8)
      expect(onDone).not.toHaveBeenCalled()
      audio.advance(0.2)
      expect(onDone.mock.calls).toEqual([['ended']])
    })
  })
})
