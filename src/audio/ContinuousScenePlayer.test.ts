import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAudio, settle, unloadAudio } from './testing/load-audio'
import type { LoadedAudio } from './testing/load-audio'
import { FakeLibrary } from './testing/fake-media'
import { FakeBufferSource, FakeEars, FakeExternalSource, levelBetween, pathsBetween } from './testing/fake-audio-context'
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
  add('music', 0.8, 30, 31, 32)
  for (const id of [30, 31, 32]) files.files.set(id, { duration: 40 })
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

const layers = (...list: [id: number, volume: number][]): SceneLayer[] => list.map(([asset_id, volume]) => ({ asset_id, volume, enabled: 1, levels_mask: 7 }))
const scene = (id: number, change: Partial<ContinuousScene> = {}): ContinuousScene => ({
  id, investigation_id: 1, name: `Cena ${id}`, notes: '', show_in_live: 1, position: 0, kind: 'continuous', music_mode: 'keep', playlist_id: null,
  music_asset_id: null, music_volume: 1, use_music_stems: 0, music_stems: [], replaces_mythos_layers: 0, sting_mythos_scale: 0, spatial_stings: 0, mythos_level: null, ambience_layers: [], stings: [], sting_min_interval_s: 10, sting_max_interval_s: 20,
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

describe('the levels of the Mythos Meter', () => {
  const at = (asset_id: number, volume: number, levels_mask: number): SceneLayer => ({ asset_id, volume, enabled: 1, levels_mask })
  /** One stem at level I, one at II and III, and one at III. */
  const reactive = (change: Partial<ContinuousScene> = {}) => scene(1, {
    use_music_stems: 1, music_volume: 0.5, music_stems: [at(30, 1, 1), at(31, 0.5, 6), at(32, 1, 4)],
    ambience_layers: [at(1, 1, 1), at(2, 1, 7), at(3, 1, 6)], ...change
  })
  const music = () => audio.ctx.nodes.filter((node) => node instanceof FakeBufferSource && !node.hasEnded && node.loop) as FakeBufferSource[]
  const gains = () => music().map((source) => levelBetween(source, audio.bus.ambientBus))

  it('open and close the stems in a ramp, and never start them again', async () => {
    await play(reactive())
    audio.advance(3)
    const sources = music()
    expect(sources).toHaveLength(3)
    expect(new Set(sources.map(({ startedAt, offset }) => `${startedAt} ${offset}`)).size).toBe(1)
    expect(gains()).toEqual([about(0.4), 0, 0])
    player.setMythosLevel(2)
    audio.advance(1)
    // Half of the 2 s of the scene
    expect(gains()).toEqual([about(0.2), about(0.1), 0])
    for (const [level, wanted] of [[2, [0, 0.2, 0]], [3, [0, 0.2, 0.4]], [1, [0.4, 0, 0]]] as const) {
      player.setMythosLevel(level)
      audio.advance(2.1)
      expect(gains()).toEqual(wanted.map(about))
      expect(music()).toEqual(sources)
    }
  })

  it('bring and take only the ambiences that change', async () => {
    await play(reactive())
    audio.advance(3)
    expect(playing()).toEqual([1, 2, 30])
    const [kept] = [...files.open].slice(1, 2)
    player.setMythosLevel(2)
    await settle()
    audio.advance(3)
    expect(playing()).toEqual([2, 3, 31])
    expect(files.open.has(kept)).toBe(true)
    expect(player.getState()).toMatchObject({ layerIds: [2, 3], stemIds: [31] })
    player.setMythosLevel(1)
    await settle()
    audio.advance(3)
    expect(playing()).toEqual([1, 2, 30])
  })

  it('start at the level that is asked for, without passing by another', async () => {
    player.play(reactive(), library, 3)
    await settle()
    audio.advance(3)
    expect(playing()).toEqual([2, 3, 31, 32])
    expect(files.decoded).toEqual(expect.arrayContaining([30, 31, 32]))
    expect(files.open.size).toBe(2)
  })

  it('go on under the vacuum, and come back in step at any level', async () => {
    await play(reactive())
    audio.advance(3)
    const sources = music()
    player.applySession({ level: 1, isVacuum: true })
    audio.advance(5)
    player.applySession({ level: 3, isVacuum: false })
    audio.advance(3)
    expect(music()).toEqual(sources)
    expect(gains()).toEqual([0, about(0.2), about(0.4)])
  })

  it('add a stem to the music that plays, in step, and take one out', async () => {
    await play(reactive({ music_stems: [at(30, 1, 7), at(31, 1, 7)] }))
    audio.advance(55.5)
    const [kept] = music()
    await play(reactive({ music_stems: [at(30, 0.5, 7), at(32, 1, 7)] }))
    audio.advance(3)
    const [first, second] = music()
    expect(first).toBe(kept)
    expect(gains()).toEqual([about(0.2), about(0.4)])
    const phase = ({ startedAt, offset }: FakeBufferSource) => (offset + audio.ctx.currentTime - startedAt!) % 40
    expect(phase(second)).toBeCloseTo(phase(first), 6)
  })

  it('change place with the track of another scene, and leave nothing at the end', async () => {
    await play(scene(2, { music_mode: 'track', music_asset_id: 10 }))
    audio.advance(3)
    await play(reactive())
    // The track stays until the layers are heard, a moment later
    expect(playing()).toEqual([1, 2, 10, 30])
    audio.advance(0.5)
    await settle()
    audio.advance(3)
    expect(playing()).toEqual([1, 2, 30])
    await play(scene(2, { music_mode: 'track', music_asset_id: 10 }))
    audio.advance(3)
    expect(playing()).toEqual([10])
    expect(music()).toEqual([])
    await play(reactive())
    player.stop()
    audio.advance(3)
    expect(playing()).toEqual([])
    expect(music()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('give their place to a track that was one of them', async () => {
    await play(reactive({ music_stems: [at(30, 1, 6), at(31, 1, 7), at(32, 1, 7)] }))
    audio.advance(3)
    await play(scene(2, { music_mode: 'track', music_asset_id: 30 }))
    audio.advance(3)
    expect(playing()).toEqual([30])
    expect(music()).toHaveLength(0)
    await play(reactive({ music_stems: [at(30, 1, 7), at(31, 1, 7)], ambience_layers: [] }))
    audio.advance(3)
    expect(playing()).toEqual([30, 31])
    expect(streams()).toEqual([])
    expect(new Set(music().map(({ startedAt }) => startedAt)).size).toBe(1)
    // The Keeper starts one of them by hand
    await assets.startLoop(sounds.get(31)!)
    audio.advance(3)
    expect(playing()).toEqual([31])
  })

  it('come back together, at the level of now, after a music that took their place for a while', async () => {
    await play(reactive())
    audio.advance(3)
    expect(player.hasStems()).toBe(true)
    await assets.startLoop(sounds.get(10)!, { fade: 0.6, sync: false })
    audio.advance(3)
    expect(playing()).toEqual([1, 2, 10])
    expect(player.hasStems()).toBe(false)
    player.setMythosLevel(3)
    assets.stopLoop(10, 3)
    player.resumeStems(3)
    // Asked twice, they start once
    player.resumeStems(3)
    await settle()
    audio.advance(4)
    expect(playing()).toEqual([2, 3, 31, 32])
    expect(music()).toHaveLength(3)
    expect(new Set(music().map(({ startedAt, offset }) => `${startedAt} ${offset}`)).size).toBe(1)
    expect(gains()).toEqual([0, about(0.2), about(0.4)])
    player.stop()
    audio.advance(3)
    expect(music()).toEqual([])
  })

  it('overlap with the playlist that they replace, until they are heard', async () => {
    await play(scene(2, { music_mode: 'playlist', playlist_id: 5 }))
    audio.advance(3)
    await play(reactive())
    expect(playlists.getState().playback).toBeNull()
    expect(playing()).toEqual([1, 2, 11, 30])
    audio.advance(0.5)
    await settle()
    audio.advance(3)
    expect(playing()).toEqual([1, 2, 30])
  })

  it('do not come in after another music was chosen while they loaded', async () => {
    const track = scene(1, { music_mode: 'track', music_asset_id: 10 })
    const layered = reactive({ music_stems: [at(30, 1, 7)], ambience_layers: [] })
    for (const [first, id] of [[track, 10], [layered, 30]] as const) {
      await play(first)
      audio.advance(3)
      const before = music()
      let read = () => {}
      files.files.get(31)!.ready = new Promise((resolve) => { read = resolve })
      await play(reactive({ music_stems: [at(31, 1, 7), at(32, 1, 7)], ambience_layers: [] }))
      await play(first)
      read()
      await settle()
      audio.advance(6)
      expect(playing()).toEqual([id])
      expect(music()).toEqual(before)
      player.stop()
      audio.advance(3)
    }
  })

  it('go on with the level under a scene that keeps the music, and leave one that has none', async () => {
    await play(reactive())
    audio.advance(3)
    await play(scene(2))
    player.setMythosLevel(3)
    audio.advance(3)
    expect(gains()).toEqual([0, about(0.2), about(0.4)])
    await play(reactive({ id: 3, music_stems: [], ambience_layers: [], replaces_mythos_layers: 1 }))
    audio.advance(3)
    expect(playing()).toEqual([])
    expect(player.replacesMythosLayers()).toBe(false)
  })

  it('take the place of the drone only when some file is there', async () => {
    const replacing = reactive({ replaces_mythos_layers: 1, music_stems: [at(30, 1, 7), at(31, 1, 7)] })
    sounds.set(30, { ...sounds.get(30)!, missing_flag: 1 })
    await play(replacing)
    expect(player.replacesMythosLayers()).toBe(true)
    sounds.set(31, { ...sounds.get(31)!, missing_flag: 1 })
    await play(replacing)
    expect(player.replacesMythosLayers()).toBe(false)
  })

  it('stop a playlist, and do not come back over a music that the Keeper chose', async () => {
    await play(scene(2, { music_mode: 'playlist', playlist_id: 5 }))
    audio.advance(3)
    await play(reactive())
    audio.advance(3)
    expect(playlists.getState().playback).toBeNull()
    await assets.startLoop(sounds.get(10)!)
    audio.advance(1)
    player.setMythosLevel(3)
    await settle()
    audio.advance(3)
    expect(playing()).toEqual([2, 3, 10])
    player.stop()
    audio.advance(3)
    expect(playing()).toEqual([10])
  })

  it('choose the stings and their pace, and say when there is none', async () => {
    const stings = [at(20, 1, 6), at(21, 1, 4)]
    await play(scene(1, { stings, sting_mythos_scale: 1, spatial_stings: 0 }))
    expect(player.getState().hasStings).toBe(false)
    audio.advance(60)
    expect(player.strikeNow()).toBeNull()
    player.setMythosLevel(2)
    expect(player.getState().hasStings).toBe(true)
    // 15 s in the middle of 10 and 20, at 0.65
    audio.advance(9.6)
    await settle()
    expect(playing()).toEqual([])
    audio.advance(0.3)
    await settle()
    expect(playing()).toEqual([20])
    player.setMythosLevel(3)
    audio.advance(5.7)
    await settle()
    expect(playing()).toEqual([])
    audio.advance(0.4)
    await settle()
    expect(playing()).toEqual([21])
  })

  it.each([
    ['everything is stopped', () => assets.stopAll()],
    ['the scene is stopped', () => player.stop()],
    ['the session closes', () => player.leave()]
  ])('leave nothing once %s', async (_name, end) => {
    await play(reactive())
    player.setMythosLevel(3)
    end()
    await settle()
    audio.advance(4)
    expect(player.getState()).toMatchObject({ scene: null, layerIds: [], stemIds: [] })
    expect(audio.playingOn('ambientBus')).toEqual([])
    expect(files.open.size).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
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

  it('spreads them around the room, except the ones that have a way of their own', async () => {
    const ears = () => audio.ctx.nodes.filter((node) => node instanceof FakeEars && pathsBetween(node, audio.bus.sfxBus).length > 0)
    const fire = vi.spyOn(assets, 'fire')
    sounds.set(21, { ...sounds.get(21)!, spatial_path: 'overhead' })
    await play({ ...withStings(), spatial_stings: 1 })
    player.strikeNow(20)
    player.strikeNow(21)
    await settle()
    expect(fire.mock.calls.map(([, options]) => options?.motion?.spatial_path)).toEqual([expect.not.stringMatching('off'), undefined])
    expect(ears()).toHaveLength(2)

    audio.advance(4)
    await play(withStings(2))
    player.strikeNow(20)
    await settle()
    expect(fire.mock.lastCall?.[1]?.motion).toBeUndefined()
    expect(ears()).toEqual([])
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

describe('the mix of the Keeper', () => {
  const rain = () => scene(1, { ambience_layers: [...layers([1, 0.4]), { ...layers([2, 1])[0], enabled: 0 }] })

  it('moves one layer, brings in one that was off, and leaves the scene as it was saved', async () => {
    const saved = rain()
    await play(saved)
    audio.advance(3)
    player.remix({ layers: { 1: { volume: 0.8, isOn: true }, 2: { volume: 1, isOn: true } } })
    await settle()
    audio.advance(2)
    expect(streams()).toEqual([about(0.4), about(0.5)])
    expect(player.getState()).toMatchObject({ layerIds: [1, 2], scene: saved })
    player.remix({ layers: { 1: { volume: 0.8, isOn: false } } })
    audio.advance(2)
    expect(playing()).toEqual([])
    player.setMythosLevel(2)
    await settle()
    expect(playing()).toEqual([])
  })

  it('ends with the scene: the next one, or the same again, is as prepared', async () => {
    await play(rain())
    player.remix({ intensity: 0, areStingsPaused: true })
    audio.advance(3)
    expect(streams()).toEqual([about(0.5 * 0.1)])
    await play(rain())
    audio.advance(3)
    expect(streams()).toEqual([about(0.2)])
    expect(player.getState().mix).toEqual({ layers: {}, intensity: 0.5, areStingsPaused: false })
    player.stop()
    player.remix({ intensity: 1 })
    expect(player.getState()).toMatchObject({ scene: null, mix: { intensity: 0.5 } })
  })

  it('mutes a stem without stopping it, and brings in another in step', async () => {
    await play(scene(1, { use_music_stems: 1, music_stems: [...layers([30, 1], [31, 1]), { ...layers([32, 1])[0], enabled: 0 }] }))
    audio.advance(3)
    const clock = assets.clockOf(30)
    expect(clock).not.toBeNull()
    player.remix({ layers: { 30: { volume: 1, isOn: false } } })
    audio.advance(2)
    expect(assets.clockOf(30)).toBe(clock)
    expect(assets.loopGain(30)).toBe(0)
    expect(playing()).toEqual([31])
    player.remix({ layers: { 32: { volume: 0.5, isOn: true } } })
    await settle()
    audio.advance(2)
    expect([30, 31, 32].map((id) => assets.clockOf(id) === clock)).toEqual([true, true, true])
    expect([30, 31, 32].map((id) => assets.loopGain(id))).toEqual([1, 1, 0.5])
    player.remix({ layers: {} })
    audio.advance(2)
    expect(assets.stemsOf(clock!)).toEqual([30, 31])
  })
})
