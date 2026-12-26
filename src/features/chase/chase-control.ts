import { AssetPlayer } from '../../audio/AssetPlayer'
import { ContinuousScenePlayer } from '../../audio/ContinuousScenePlayer'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { musicSourceOf } from '../../state/continuous-scene'
import type { ChaseOutcome } from '../../shared/types/chase.types'
import type { ChaseEvent, ChaseMemory } from '../../state/chase-rules'
import { useAudioStore } from '../../state/audio.store'
import { useChaseStore } from '../../state/chase.store'
import { useMythosStore } from '../../state/mythos.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useInvestigationStore } from '../investigations/investigation.store'
import { playlistSource } from '../soundboard/playlist-playback'

/** Into the music of the chase, on the first beat of the pulse. */
const ENTER_FADE = 0.6
/** Back to what was heard before, when they escape. */
const RETURN_FADE = 3
/** The same when the Keeper calls the chase off. */
const CANCEL_FADE = 0.4
/** The dry cut of being caught. */
const CUT_FADE = 0.04

/** The music that the chase put on, to take away with it. */
let own: { kind: 'playlist' | 'track'; id: number } | null = null

const findAsset = (id: number) => useAudioStore.getState().assets.find((asset) => asset.id === id)
const isMusic = (id: number | undefined) => id !== undefined && findAsset(id)?.type === 'music'
const playingPlaylist = () => PlaylistPlayer.getState().playback?.playlistId ?? null

/** Without the layers of a scene, which start and stop together. */
const playingMusic = (except?: number) => [...AssetPlayer.getPlayingIds()].filter((id) => id !== except && isMusic(id) && AssetPlayer.clockOf(id) === null)

/** The music that is heard now, whoever put it on. */
function remember(): ChaseMemory {
  const { playback } = PlaylistPlayer.getState()
  return {
    level: useMythosStore.getState().level,
    sceneId: ContinuousScenePlayer.getState().scene?.id ?? null,
    playlist: playback && { id: playback.playlistId, itemId: playback.itemId, gain: PlaylistPlayer.getGain() },
    music: playingMusic(playback?.asset.id).map((id) => ({ id, gain: AssetPlayer.loopGain(id) })),
    hasStems: ContinuousScenePlayer.hasStems()
  }
}

/** The chase does not wait for the bar of what it takes the place of. */
function loop(id: number, fade: number, gain?: number): void {
  const asset = findAsset(id)
  if (asset) AssetPlayer.startLoop(asset, { gain, fade, sync: false }).catch((cause: unknown) => console.error(`[Chase] could not play asset ${id}`, cause))
}

/** Music takes the place of music by itself, but not of the ambience in a playlist, nor the other way around. Without a choice that can be played, the music goes on. */
function playChaseMusic(): void {
  const { activeInvestigation } = useInvestigationStore.getState()
  if (!activeInvestigation) return
  const { chase_music_mode: mode, chase_playlist_id: playlistId, chase_music_asset_id: trackId } = activeInvestigation
  if (mode === 'playlist' && playlistId !== null && playlistId !== playingPlaylist()) {
    const first = usePlaylistsStore.getState().playlists.find(({ id }) => id === playlistId)?.items[0]
    if (!first) return
    if (!isMusic(first.asset_id)) AssetPlayer.stopMusic(ENTER_FADE)
    own = { kind: 'playlist', id: playlistId }
    PlaylistPlayer.play(playlistSource(playlistId), { fade: ENTER_FADE, sync: false })
  } else if (mode === 'track' && trackId !== null && isMusic(trackId) && !AssetPlayer.getPlayingIds().has(trackId)) {
    own = { kind: 'track', id: trackId }
    if (!isMusic(PlaylistPlayer.getState().playback?.asset.id)) PlaylistPlayer.stop(ENTER_FADE)
    loop(trackId, ENTER_FADE)
  }
}

function stopOwnMusic(seconds: number): void {
  if (own?.kind === 'playlist' && playingPlaylist() === own.id) PlaylistPlayer.stop(seconds)
  if (own?.kind === 'track') AssetPlayer.stopLoop(own.id, seconds)
  own = null
}

/** Whether the Keeper chose the music during the chase: that is worth more than what was heard before it. */
function hasNewMusic({ sceneId, playlist, music, hasStems }: ChaseMemory): boolean {
  const { scene } = ContinuousScenePlayer.getState()
  if (scene && scene.id !== sceneId && musicSourceOf(scene) !== 'keep') return true
  if (ContinuousScenePlayer.hasStems() && !hasStems) return true
  const { playback } = PlaylistPlayer.getState()
  if (playback && playback.playlistId !== playlist?.id && !(own?.kind === 'playlist' && own.id === playback.playlistId)) return true
  return playingMusic(playback?.asset.id).some((id) => !(own?.kind === 'track' && own.id === id) && !music.some((one) => one.id === id))
}

/** Gives back the music that the chase took away, unless another one took its place. A scene still holds what it had put on. */
function restore(memory: ChaseMemory, fade: number): void {
  const isWanted = own !== null && !hasNewMusic(memory)
  stopOwnMusic(fade)
  if (!isWanted) return
  const { playlist, music, hasStems } = memory
  if (playlist && playingPlaylist() !== playlist.id && usePlaylistsStore.getState().playlists.some(({ id }) => id === playlist.id)) {
    PlaylistPlayer.play(playlistSource(playlist.id), { gain: playlist.gain, itemId: playlist.itemId, fade, sync: false })
  }
  for (const { id, gain } of music) if (!AssetPlayer.getPlayingIds().has(id)) loop(id, fade, gain)
  if (hasStems) ContinuousScenePlayer.resumeStems(fade)
}

/** What "Iniciar Perseguição" does, from the button, the key or the virtual tabletop. */
export function startChase(options: Omit<Extract<ChaseEvent, { type: 'chase_started' }>, 'type' | 'memory'> = {}): void {
  const { isActive, dispatch } = useChaseStore.getState()
  if (isActive) return
  own = null
  dispatch({ type: 'chase_started', ...options, memory: remember() })
  playChaseMusic()
}

export function endChase(outcome: ChaseOutcome): void {
  const { isActive, memory, dispatch } = useChaseStore.getState()
  if (!isActive) return
  dispatch({ type: 'chase_ended', outcome })
  if (outcome === 'caught') stopOwnMusic(CUT_FADE)
  else if (memory) restore(memory, outcome === 'escaped' ? RETURN_FADE : CANCEL_FADE)
}

/** The session screen closed. */
export function leaveChase(): void {
  stopOwnMusic(CANCEL_FADE)
  useChaseStore.getState().dispatch({ type: 'screen_left' })
}

// "Parar tudo", from any screen or from a scene: nothing comes back
AssetPlayer.onStopAll(() => {
  own = null
  useChaseStore.getState().dispatch({ type: 'chase_ended', outcome: 'aborted' })
})
