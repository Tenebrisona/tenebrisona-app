import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Asset, ContinuousScene, Investigation, Playlist } from '../../shared/types/investigation.types'
import type { LoopMix } from '../../audio/AssetPlayer'

/** Loops alone, with their gains: a music takes the place of the one before, as in the real player. */
const { player } = vi.hoisted(() => {
  const loops = new Map<number, number>()
  const listeners = new Set<() => void>()
  /** Of the tracks of a playlist, which learns that someone stopped them. */
  const tracks = new Map<number, (end: 'stopped') => void>()
  const remove = (id: number) => {
    const onDone = tracks.get(id)
    tracks.delete(id)
    if (loops.delete(id)) onDone?.('stopped')
  }
  const start = async ({ id, type }: { id: number; type: string }, { gain = 1 }: { gain?: number } = {}) => {
    if (type === 'music') for (const other of [...loops.keys()]) if (other >= 10) remove(other)
    loops.set(id, gain)
    return true
  }
  return {
    player: {
      loops,
      startLoop: vi.fn(start),
      playTrack: vi.fn(async (asset: { id: number; type: string }, onDone: (end: 'stopped') => void, mix?: LoopMix) => {
        const hasStarted = await start(asset, mix)
        tracks.set(asset.id, onDone)
        return hasStarted
      }),
      stopLoop: vi.fn((id: number) => remove(id)),
      cutLoop: (id: number) => remove(id),
      clockOf: () => null,
      stemsOf: () => [],
      stopStems: () => {},
      dropLoadingStems: () => {},
      stopMusic: vi.fn(() => [...loops.keys()].filter((id) => id >= 10).forEach(remove)),
      setLoopGain: (id: number, gain: number) => void loops.set(id, gain),
      loopGain: (id: number) => loops.get(id) ?? 1,
      getPlayingIds: () => new Set(loops.keys()),
      warm: async () => {},
      onStopAll: (listener: () => void) => listeners.add(listener),
      stopAll: () => {
        loops.clear()
        listeners.forEach((listener) => listener())
      }
    }
  }
})
vi.mock('../../audio/AssetPlayer', () => ({ AssetPlayer: player }))
vi.mock('../../audio/AudioEngine', () => ({ AudioEngine: { currentTime: 0, resume: async () => {} } }))
const { ContinuousScenePlayer } = await import('../../audio/ContinuousScenePlayer')
const { PlaylistPlayer } = await import('../../audio/PlaylistPlayer')
const { useAudioStore } = await import('../../state/audio.store')
const { useChaseStore } = await import('../../state/chase.store')
const { useMythosStore } = await import('../../state/mythos.store')
const { usePlaylistsStore } = await import('../../state/playlists.store')
const { useInvestigationStore } = await import('../investigations/investigation.store')
const { playlistSource } = await import('../soundboard/playlist-playback')
const { playScene } = await import('../soundboard/scene-player')
const { endChase, leaveChase, startChase } = await import('./chase-control')

// From 10 on, they are music
const [RAIN, WIND, WALTZ, HUNT, JAZZ, BLUES] = [1, 2, 10, 11, 12, 13]
const assets = [RAIN, WIND, WALTZ, HUNT, JAZZ, BLUES].map((id) => ({ id, title: `${id}`, type: id < 10 ? 'ambience' : 'music' }) as Asset)
const playlist = (id: number, ...ids: number[]) =>
  ({ id, investigation_id: 1, name: `${id}`, mode: 'loop', items: ids.map((asset_id, i) => ({ id: id * 10 + i, playlist_id: id, asset_id, position: i })) }) as Playlist
const [CHASES, BAR] = [1, 2]
const scene = (id: number, change: Partial<ContinuousScene> = {}): ContinuousScene => ({
  id, investigation_id: 1, name: `${id}`, notes: '', show_in_live: 1, position: 0, kind: 'continuous', mythos_level: null, crossfade_ms: 2000,
  ambience_layers: [{ asset_id: RAIN, volume: 0.8, enabled: 1, levels_mask: 7 }], music_mode: 'track', music_asset_id: WALTZ, music_volume: 0.5, playlist_id: null,
  stings: [], sting_min_interval_s: 20, sting_max_interval_s: 40, ...change
} as ContinuousScene)

const settle = () => new Promise((resolve) => setTimeout(resolve))
const heard = () => Object.fromEntries([...player.loops].sort(([a], [b]) => a - b))
const music = (id: number) => player.startLoop(assets.find((asset) => asset.id === id)!)
const choose = (chase: Partial<Investigation>) => useInvestigationStore.setState({ activeInvestigation: { id: 1, ...chase } as Investigation })
async function start() {
  startChase()
  await settle()
}
async function end(outcome: Parameters<typeof endChase>[0]) {
  endChase(outcome)
  await settle()
}

beforeEach(() => {
  vi.stubGlobal('window', { api: { logEvent: async () => {} } })
  useAudioStore.setState({ assets })
  usePlaylistsStore.setState({ playlists: [playlist(CHASES, HUNT), playlist(BAR, JAZZ, BLUES)] })
  choose({ chase_music_mode: 'track', chase_music_asset_id: HUNT, chase_playlist_id: CHASES })
})
afterEach(() => {
  player.stopAll()
  PlaylistPlayer.stop()
  ContinuousScenePlayer.stop()
  useMythosStore.getState().dispatch({ type: 'level_set', level: 1 })
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it.each(['track', 'playlist'] as const)('gives back the track of the scene at its volume, after a %s', async (mode) => {
  choose({ chase_music_mode: mode, chase_music_asset_id: HUNT, chase_playlist_id: CHASES })
  playScene(scene(7))
  await settle()
  await start()
  expect(heard()).toEqual({ [RAIN]: 0.8, [HUNT]: 1 })
  await end('escaped')
  expect(heard()).toEqual({ [RAIN]: 0.8, [WALTZ]: 0.5 })
  expect(player.startLoop).toHaveBeenLastCalledWith(expect.objectContaining({ id: WALTZ }), { gain: 0.5, fade: 3, sync: false })
  // It still belongs to the scene, whose own crossfade did not change
  expect(ContinuousScenePlayer.getState().scene?.crossfade_ms).toBe(2000)
  ContinuousScenePlayer.stop()
  expect(heard()).toEqual({})
})

it('gives back the playlist from the track that was on, at its volume', async () => {
  PlaylistPlayer.play(playlistSource(BAR), { gain: 0.6 })
  await settle()
  PlaylistPlayer.next()
  await settle()
  await start()
  expect(PlaylistPlayer.getState().playback).toBeNull()
  await end('aborted')
  expect(heard()).toEqual({ [BLUES]: 0.6 })
})

it.each([
  ['escaped', 1, 3], ['aborted', 1, 0.4], ['caught', 0, 0]
] as const)('leaves the layers of a scene to their player, when it ends as %s', async (outcome, times, fade) => {
  const hasStems = vi.spyOn(ContinuousScenePlayer, 'hasStems').mockReturnValue(true)
  const resume = vi.spyOn(ContinuousScenePlayer, 'resumeStems').mockImplementation(() => {})
  await start()
  hasStems.mockReturnValue(false)
  await end(outcome)
  expect(resume).toHaveBeenCalledTimes(times)
  if (times) expect(resume).toHaveBeenCalledWith(fade)

  // Layers that came in during the chase are a choice of the Keeper
  resume.mockClear()
  await start()
  hasStems.mockReturnValue(true)
  await end(outcome)
  expect(resume).not.toHaveBeenCalled()
  vi.restoreAllMocks()
})

it('leaves alone an ambience that the Keeper stopped before or during the chase', async () => {
  playScene(scene(7, { ambience_layers: [RAIN, WIND].map((asset_id) => ({ asset_id, volume: 1, enabled: 1, levels_mask: 7 })) }))
  await settle()
  player.stopLoop(RAIN)
  await start()
  player.stopLoop(WIND)
  await end('escaped')
  expect(heard()).toEqual({ [WALTZ]: 0.5 })
})

it('keeps the scene that the Keeper went to during the chase', async () => {
  playScene(scene(7))
  await settle()
  await start()
  playScene(scene(8, { ambience_layers: [{ asset_id: WIND, volume: 1, enabled: 1, levels_mask: 7 }], music_mode: 'silence', music_asset_id: null }))
  await settle()
  await end('escaped')
  expect(ContinuousScenePlayer.getState().scene?.id).toBe(8)
  expect(heard()).toEqual({ [WIND]: 1 })
})

it('keeps the music that the Keeper chose during the chase', async () => {
  await music(WALTZ)
  await start()
  await music(JAZZ)
  await end('escaped')
  expect(heard()).toEqual({ [JAZZ]: 1 })

  await start()
  PlaylistPlayer.play(playlistSource(BAR))
  await settle()
  await end('escaped')
  expect(PlaylistPlayer.getState().playback?.playlistId).toBe(BAR)
})

it('without music of its own, the chase touches nothing', async () => {
  choose({ chase_music_mode: 'keep' })
  await music(WALTZ)
  await start()
  player.stopLoop(WALTZ)
  await end('escaped')
  expect(heard()).toEqual({})
})

it('gives nothing back when they are caught, when everything stops or when the session closes', async () => {
  await music(WALTZ)
  await start()
  await end('caught')
  expect(heard()).toEqual({})
  expect(player.stopLoop).toHaveBeenLastCalledWith(HUNT, 0.04)
  expect(useMythosStore.getState().level).toBe(3)

  await music(WALTZ)
  await start()
  player.stopAll()
  await settle()
  expect(heard()).toEqual({})
  expect(useChaseStore.getState().isActive).toBe(false)

  await music(WALTZ)
  await start()
  leaveChase()
  await settle()
  expect(heard()).toEqual({})
})

it('forgets music that was deleted during the chase', async () => {
  await music(WALTZ)
  await start()
  useAudioStore.setState({ assets: assets.filter(({ id }) => id !== WALTZ) })
  await end('escaped')
  expect(heard()).toEqual({})
})
