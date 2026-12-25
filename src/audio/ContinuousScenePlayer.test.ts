import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeLibrary } from './testing/fake-media'
import { FakeBufferSource, FakeExternalSource, levelBetween } from './testing/fake-audio-context'
import type { SceneLibrary } from './ContinuousScenePlayer'
import type { Asset, AssetType, ContinuousScene, SceneLayer } from '../shared/types/investigation.types'
import { NEW_ASSET } from '../shared/testing/new-asset'

let audio: LoadedAudio
let files: FakeLibrary
let player: typeof import('./ContinuousScenePlayer').ContinuousScenePlayer
let assets: typeof import('./AssetPlayer').AssetPlayer
let playlists: typeof import('./PlaylistPlayer').PlaylistPlayer
let sounds: Map<number, Asset>
const onError = vi.fn()
let library: SceneLibrary

beforeEach(async () => {
  onError.mockReset()
  audio = await loadAudio()
  files = new FakeLibrary(audio.ctx)
  assets = (await import('./AssetPlayer')).AssetPlayer
  playlists = (await import('./PlaylistPlayer')).PlaylistPlayer
  player = (await import('./ContinuousScenePlayer')).ContinuousScenePlayer
  player.random = () => 0.5
  sounds = new Map()
  const add = (type: AssetType, volume: number, ...ids: number[]) => ids.forEach((id) => {
    files.files.set(id, { duration: type === 'sfx' ? 1 : 600 })
    sounds.set(id, { ...NEW_ASSET, id, type, title: `Som ${id}`, file_path: 'x', volume })
  })
  add('ambience', 0.5, 1, 2, 3)
  add('music', 0.8, 10, 11, 12)
  add('sfx', 0.6, 20, 21)
  library = {
    find: (id) => sounds.get(id),
    playlist: (id) => ({
      read: () => ({ id, name: 'Noite', mode: 'loop', crossfadeMs: 3000, tracks: [{ itemId: 1, asset: sounds.get(11)! }, { itemId: 2, asset: sounds.get(12)! }] }),
      onTrack: () => {}
    }),
    onError
  }
})
afterEach(() => {
  unloadAudio()
  vi.restoreAllMocks()
})

const layers = (...list: [id: number, volume: number][]): SceneLayer[] => list.map(([asset_id, volume]) => ({ asset_id, volume, enabled: 1 }))
const scene = (id: number, change: Partial<ContinuousScene> = {}): ContinuousScene => ({
  id, investigation_id: 1, name: `Cena ${id}`, notes: '', show_in_live: 1, position: 0, kind: 'continuous', music_mode: 'keep', playlist_id: null,
  music_asset_id: null, music_volume: 1, mythos_level: null, ambience_layers: [], stings: [], sting_min_interval_s: 10, sting_max_interval_s: 20,
  crossfade_ms: 2000, ...change
})
const play = async (next: ContinuousScene) => {
  player.play(next, library)
  await settle()
}
const playing = () => [...assets.getPlayingIds()].sort((a, b) => a - b)
const levels = (type: typeof FakeBufferSource | typeof FakeExternalSource, bus: 'ambientBus' | 'sfxBus') =>
  audio.ctx.nodes.filter((node) => node instanceof type).map((node) => levelBetween(node, audio.bus[bus])).filter((level) => level > 0.0001)
/** Each stream has two elements, one for each pass of the loop, at the same level. */
const streams = () => levels(FakeExternalSource, 'ambientBus').filter((_, i) => i % 2 === 0)
/** In the middle of a crossfade. */
const HALF = Math.SQRT1_2
const about = (value: number) => expect.closeTo(value, 3) as number

describe('the ambiences', () => {
  it('come in over the time of the scene, at a volume over the one of the sound', async () => {
    await play(scene(1, { ambience_layers: layers([1, 0.4], [2, 1]) }))
    audio.advance(1)
    expect(streams()).toEqual([about(0.5 * 0.4 * HALF), about(0.5 * HALF)])
    audio.advance(1.1)
    expect(streams()).toEqual([about(0.2), about(0.5)])
    expect(sounds.get(1)!.volume).toBe(0.5)
  })

  it('keeps the loop that both scenes have, and only moves its volume', async () => {
    await play(scene(1, { ambience_layers: layers([1, 1], [2, 0.4]) }))
    audio.advance(3)
    const opened = files.open.size
    await play(scene(2, { ambience_layers: layers([2, 0.8], [3, 1]) }))
    // One more file, and not two: the shared one is still the same stream
    expect(files.open.size).toBe(opened + 1)
    audio.advance(1)
    // Equal power: the two ambiences keep the loudness of one
    expect(streams()).toEqual([about(0.5 * HALF), about(0.5 * 0.6), about(0.5 * HALF)])
    audio.advance(2)
    expect(streams()).toEqual([about(0.4), about(0.5)])
    expect(playing()).toEqual([2, 3])
    expect(files.open.size).toBe(2)
  })

  it('leaves the volume of the sound free, and the next click has it whole', async () => {
    await play(scene(1, { ambience_layers: layers([1, 0.5]) }))
    audio.advance(3)
    assets.setVolume(1, 1)
    audio.advance(1)
    expect(streams()).toEqual([about(0.5)])
    player.stop()
    audio.advance(3)
    await assets.startLoop(sounds.get(1)!)
    audio.advance(1)
    expect(streams()).toEqual([about(0.5)])
    expect(sounds.get(1)!.volume).toBe(0.5)
  })

  it('leave the ones that the Keeper started, and tell of one that cannot play', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await assets.startLoop(sounds.get(3)!)
    files.files.delete(2)
    await play(scene(1, { ambience_layers: layers([1, 1], [2, 1]) }))
    expect(onError).toHaveBeenCalledWith(sounds.get(2), expect.anything())
    expect(playing()).toEqual([1, 3])
    player.stop()
    audio.advance(3)
    expect(playing()).toEqual([3])
  })
})

describe('the music', () => {
  it('plays a track over the one before, and takes it away at the end', async () => {
    await assets.startLoop(sounds.get(10)!)
    audio.advance(1)
    await play(scene(1, { music_mode: 'track', music_asset_id: 11, music_volume: 0.5 }))
    audio.advance(1)
    expect(streams()).toEqual([about(0.8 * HALF), about(0.8 * 0.5 * HALF)])
    audio.advance(2)
    expect(playing()).toEqual([11])
    expect(streams()).toEqual([about(0.4)])
    player.stop()
    audio.advance(3)
    expect(playing()).toEqual([])
  })

  it('takes away the track of the scene before when the new one never came in', async () => {
    await play(scene(1, { music_mode: 'track', music_asset_id: 10 }))
    audio.advance(3)
    files.files.get(11)!.ready = new Promise(() => {})
    await play(scene(2, { music_mode: 'track', music_asset_id: 11 }))
    player.stop()
    audio.advance(3)
    expect(playing()).toEqual([])
  })

  it('goes back to the track before, and the one still loading does not come in later', async () => {
    let read = () => {}
    await play(scene(1, { music_mode: 'track', music_asset_id: 10 }))
    files.files.get(11)!.ready = new Promise((resolve) => { read = resolve })
    await play(scene(2, { music_mode: 'track', music_asset_id: 11 }))
    await play(scene(1, { music_mode: 'track', music_asset_id: 10 }))
    read()
    await settle()
    audio.advance(3)
    expect(playing()).toEqual([10])
  })

  it('plays a playlist with the volume of the scene in every track, and does not start it again', async () => {
    await play(scene(1, { music_mode: 'playlist', playlist_id: 5, music_volume: 0.5 }))
    audio.advance(3)
    expect(streams()).toEqual([about(0.4)])
    playlists.next()
    await settle()
    audio.advance(3)
    expect(playing()).toEqual([12])
    expect(streams()).toEqual([about(0.4)])
    await play(scene(2, { music_mode: 'playlist', playlist_id: 5, music_volume: 1 }))
    audio.advance(3)
    expect(playlists.getState().playback?.asset.id).toBe(12)
    expect(streams()).toEqual([about(0.8)])
    player.stop()
    audio.advance(3)
    expect(playlists.getState().playback).toBeNull()
  })

  it('keeps or silences what plays', async () => {
    await assets.startLoop(sounds.get(10)!)
    await play(scene(1))
    player.stop()
    audio.advance(3)
    expect(playing()).toEqual([10])
    await play(scene(2, { music_mode: 'silence' }))
    audio.advance(3)
    expect(playing()).toEqual([])
  })

  it('does not take away the music that the Keeper chose later', async () => {
    await play(scene(1, { music_mode: 'track', music_asset_id: 11 }))
    await assets.startLoop(sounds.get(10)!)
    player.stop()
    audio.advance(3)
    expect(playing()).toEqual([10])
  })
})

describe('from a playlist to a track', () => {
  it('keeps the playlist until the track is heard, and stops it with the scene if it never is', async () => {
    await play(scene(1, { music_mode: 'playlist', playlist_id: 5 }))
    audio.advance(3)
    files.files.get(10)!.ready = new Promise(() => {})
    await play(scene(2, { music_mode: 'track', music_asset_id: 10 }))
    audio.advance(1)
    expect(streams()).toEqual([about(0.8)])
    expect(playlists.getState().playback).toBeNull()
    player.stop()
    audio.advance(3)
    expect(playing()).toEqual([])
  })

  it('goes from a track to a playlist without a hole', async () => {
    await play(scene(1, { music_mode: 'track', music_asset_id: 10 }))
    audio.advance(3)
    await play(scene(2, { music_mode: 'playlist', playlist_id: 5 }))
    audio.advance(1)
    expect(streams()).toEqual([about(0.8 * HALF), about(0.8 * HALF)])
    audio.advance(2)
    expect(playing()).toEqual([11])
  })

  it('is silent at once when the session closes', async () => {
    await play(scene(1, { music_mode: 'track', music_asset_id: 10, ambience_layers: layers([1, 1]) }))
    audio.advance(3)
    player.leave()
    audio.advance(0.05)
    expect(streams()).toEqual([])
  })

  it('is silent at once also in the middle of a change of scene', async () => {
    await play(scene(1, { music_mode: 'track', music_asset_id: 10, ambience_layers: layers([1, 1]) }))
    audio.advance(3)
    await play(scene(2, { music_mode: 'track', music_asset_id: 12, ambience_layers: layers([2, 1]), crossfade_ms: 10_000 }))
    audio.advance(4)
    expect(streams()).toHaveLength(4)
    player.leave()
    audio.advance(0.05)
    expect(streams()).toEqual([])
  })

  it('keeps the music of the scene before when the new one is given up while it waits for the bar', async () => {
    sounds.set(10, { ...sounds.get(10)!, bpm: 60, time_signature: '4/4' })
    await play(scene(1, { music_mode: 'track', music_asset_id: 10 }))
    audio.advance(3.1)
    await play(scene(2, { music_mode: 'track', music_asset_id: 12 }))
    expect(playing()).toEqual([10, 12])
    assets.cutLoop(12)
    await settle()
    audio.advance(3)
    expect(playing()).toEqual([10])
    expect(streams()).toEqual([about(0.8)])
    player.stop()
    audio.advance(3)
    expect(playing()).toEqual([])
  })
})

describe('the stings', () => {
  const withStings = (id = 1) => scene(id, { stings: layers([20, 0.5], [21, 0.5]) })
  const shots = () => levels(FakeBufferSource, 'sfxBus')

  it('strike in the drawn time, at the volume of the scene', async () => {
    await play(withStings())
    audio.advance(14.8)
    expect(shots()).toEqual([])
    audio.advance(0.3)
    await settle()
    expect(shots()).toEqual([about(0.3)])
  })

  it('strikes when the Keeper asks, and not in the vacuum', async () => {
    await play(withStings())
    expect(player.strikeNow(21)).toBe(21)
    await settle()
    expect(playing()).toEqual([21])
    player.hold(true)
    audio.advance(60)
    expect(player.strikeNow()).toBeNull()
    expect(playing()).toEqual([])
    player.hold(false)
    audio.advance(15.1)
    await settle()
    expect(playing()).toEqual([20])
  })

  it.each([
    ['everything is stopped', () => assets.stopAll()],
    ['the scene is stopped', () => player.stop()],
    ['the session closes', () => player.leave()]
  ])('never strikes again once %s', async (_name, end) => {
    await play({ ...withStings(), ambience_layers: layers([1, 1]) })
    player.strikeNow()
    end()
    expect(player.getState().scene).toBeNull()
    await settle()
    audio.advance(4)
    expect(playing()).toEqual([])
    expect(audio.playingOn('ambientBus')).toEqual([])
    expect(files.open.size).toBe(0)
    audio.advance(100)
    await settle()
    expect(audio.playingOn('sfxBus')).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })
})
