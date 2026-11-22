import { AssetPlayer } from '../../audio/AssetPlayer'
import { ContinuousScenePlayer } from '../../audio/ContinuousScenePlayer'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import type { ChaseOutcome } from '../../shared/types/chase.types'
import type { ChaseEvent, ChaseMemory } from '../../state/chase-rules'
import { useAudioStore } from '../../state/audio.store'
import { useChaseStore } from '../../state/chase.store'
import { useMythosStore } from '../../state/mythos.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { useInvestigationStore } from '../investigations/investigation.store'
import { playlistSource } from '../soundboard/playlist-playback'
import { resumeAtmosphere } from '../soundboard/scene-player'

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

/** What is heard now. The effects end by themselves, and are left out. */
function remember(): ChaseMemory {
  const { scene, layerIds } = ContinuousScenePlayer.getState()
  const held = new Set([...layerIds, PlaylistPlayer.getState().playback?.asset.id, scene?.music_mode === 'track' ? scene.music_asset_id : null])
  const isLoop = (id: number) => ['music', 'ambience'].includes(findAsset(id)?.type ?? '')
  return {
    level: useMythosStore.getState().level,
    sceneId: scene?.id ?? null,
    playlistId: playingPlaylist(),
    loopIds: [...AssetPlayer.getPlayingIds()].filter((id) => !held.has(id) && isLoop(id))
  }
}

function loop(id: number, fade: number): void {
  const asset = findAsset(id)
  if (asset) AssetPlayer.startLoop(asset, { fade }).catch((cause: unknown) => console.error(`[Chase] could not play asset ${id}`, cause))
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
    PlaylistPlayer.play(playlistSource(playlistId), { fade: ENTER_FADE })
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

/** Only what is missing comes back: what played through the chase goes on without a cut. */
function restore({ sceneId, playlistId, loopIds }: ChaseMemory, fade: number): void {
  const now = remember()
  const hadOwn = own !== null
  stopOwnMusic(fade)
  const scene = useScenesStore.getState().scenes.find(({ id }) => id === sceneId)
  // Also when only its music was replaced
  if (scene?.kind === 'continuous' && (hadOwn || now.sceneId !== sceneId)) resumeAtmosphere(scene, fade)
  if (playlistId !== null && playingPlaylist() !== playlistId && usePlaylistsStore.getState().playlists.some(({ id }) => id === playlistId)) {
    PlaylistPlayer.play(playlistSource(playlistId), { fade })
  }
  for (const id of loopIds) if (!AssetPlayer.getPlayingIds().has(id)) loop(id, fade)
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
