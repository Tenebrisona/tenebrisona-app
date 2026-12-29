import type { Asset, Investigation, Playlist, Scene } from '../shared/types/investigation.types'
import type { VttStage, VttSubmix } from '../shared/types/vtt.types'
import { selectLibrary } from './audio.store'
import type { SessionLoadout } from './session-loadout'
import type { VolumeState } from './volume.store'

/** Of each list: a whole library on the table would make every change of the state a big message. */
export const MAX_STAGE_ITEMS = 200

export interface StageSources {
  investigation: Pick<Investigation, 'id' | 'title'>
  isLive: boolean
  isPaused: boolean
  assets: readonly Asset[]
  playlists: readonly Playlist[]
  scenes: readonly Scene[]
  loadout: Pick<SessionLoadout, 'loops' | 'effects'>
  playingIds: ReadonlySet<number>
  playback: { playlistId: number; asset: Pick<Asset, 'title'> } | null
  /** The sequence that is running, and the atmosphere. */
  runningSceneId: number | null
  atmosphereId: number | null
  /** Some sting of the atmosphere may strike at the level of now. */
  hasStings: boolean
  volume: Pick<VolumeState, 'master' | 'volumes' | 'muted' | 'dialogueMode'>
}

/** What plays never stays out. The order does not change. */
function fitting<T>(items: readonly T[], isPlaying: (item: T) => boolean): T[] {
  let room = MAX_STAGE_ITEMS - items.filter(isPlaying).length
  return items.filter((item) => isPlaying(item) || room-- > 0).slice(0, MAX_STAGE_ITEMS)
}

export const toSubmix = ({ master, volumes, muted, dialogueMode }: StageSources['volume']): VttSubmix => ({
  master,
  ...volumes,
  musicMuted: muted.music,
  ambienceMuted: muted.ambience,
  sfxMuted: muted.sfx,
  dialogueMode
})

/** What the tabletop shows of the stage: names, ids and what is on, and never a note, a file or a step. */
export function toStage({
  investigation, isLive, isPaused, assets, playlists, scenes, loadout, playingIds, playback, runningSceneId, atmosphereId, hasStings, volume
}: StageSources): VttStage {
  const isOn = ({ id }: { id: number }) => playingIds.has(id)
  const onTable = new Set(loadout.loops.map(({ id }) => id))
  const isLoop = (asset: Asset): asset is Asset & { type: 'music' | 'ambience' } => asset.type === 'music' || asset.type === 'ambience'
  const isEffect = (asset: Asset): asset is Asset & { type: 'sfx' | 'voice' } => asset.type === 'sfx' || asset.type === 'voice'
  const loops = [...loadout.loops, ...selectLibrary(assets).filter((asset) => isOn(asset) && !onTable.has(asset.id))].filter(isLoop)
  const isActive = ({ id }: Scene) => id === runningSceneId || id === atmosphereId
  const isPlaylistOn = ({ id }: Playlist) => playback?.playlistId === id
  return {
    investigation: { id: investigation.id, title: investigation.title },
    isLive,
    isPaused,
    scenes: fitting(scenes, isActive).map((scene) => ({
      id: scene.id,
      name: scene.name,
      kind: scene.kind,
      isActive: isActive(scene),
      hasStings: scene.id === atmosphereId ? hasStings : scene.kind === 'continuous' && scene.stings.length > 0
    })),
    playlists: fitting(playlists, isPlaylistOn).map((playlist) => ({
      id: playlist.id, name: playlist.name, isPlaying: isPlaylistOn(playlist), currentTrack: isPlaylistOn(playlist) ? playback!.asset.title : null
    })),
    loops: fitting(loops, isOn).map((asset) => ({ id: asset.id, title: asset.title, type: asset.type, isPlaying: isOn(asset), volume: asset.volume })),
    effects: fitting(loadout.effects.filter(isEffect), isOn).map((asset) => ({ id: asset.id, title: asset.title, type: asset.type, isPlaying: isOn(asset) })),
    submix: toSubmix(volume)
  }
}
