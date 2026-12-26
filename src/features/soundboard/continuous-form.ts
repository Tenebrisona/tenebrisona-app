import { activeLayers, activeStems, activeStings, musicSourceOf } from '../../state/continuous-scene'
import { parseDelay } from './scene-form'
import { ALL_MYTHOS_MASK, SCENE_CROSSFADE_MS, STING_INTERVAL_S } from '../../shared/types/investigation.types'
import type { Asset, ContinuousScene, SceneLayer, SceneMusicMode } from '../../shared/types/investigation.types'
import type { SceneData } from '../../shared/types/ipc'
import type { MythosLevel } from '../../shared/types/audio.types'
import { t } from '../../shared/i18n'

/** How often a sting comes, in seconds. */
export const STING_PACES = [
  { id: 'rare', min: 45, max: 90 },
  { id: 'moderate', min: 20, max: 45 },
  { id: 'intense', min: 8, max: 20 }
] as const

/** The stems are one more way to have music in the form, and a flag of their own in the database. */
export type MusicChoice = SceneMusicMode | 'stems'

export interface ContinuousDraft {
  musicMode: MusicChoice
  playlistId: number | null
  musicId: number | null
  musicVolume: number
  stems: SceneLayer[]
  replacesMythos: boolean
  level: MythosLevel | null
  crossfadeMs: number
  layers: SceneLayer[]
  stings: SceneLayer[]
  /** In seconds, as they are typed. */
  minWait: string
  maxWait: string
  scalesStings: boolean
  /** The stings without a way of their own move around the room. */
  spreadsStings: boolean
}

const NEW_DRAFT: ContinuousDraft = {
  musicMode: 'keep', playlistId: null, musicId: null, musicVolume: 1, stems: [], replacesMythos: false, level: null, crossfadeMs: SCENE_CROSSFADE_MS.default,
  layers: [], stings: [], minWait: String(STING_PACES[1].min), maxWait: String(STING_PACES[1].max), scalesStings: false, spreadsStings: false
}

export function toContinuousDraft(scene: ContinuousScene | undefined, assets: readonly Asset[]): ContinuousDraft {
  if (!scene) return NEW_DRAFT
  const typeOf = (id: number) => assets.find((asset) => asset.id === id)?.type
  /** One that is off stays, and one that changed type does not. */
  const kept = (layers: SceneLayer[], active: typeof activeLayers) => {
    const valid = new Set(active(layers.map((layer) => ({ ...layer, enabled: 1 })), typeOf).map(({ asset_id }) => asset_id))
    return layers.filter(({ asset_id }) => valid.has(asset_id))
  }
  return {
    musicMode: musicSourceOf(scene),
    playlistId: scene.playlist_id,
    musicId: scene.music_asset_id !== null && typeOf(scene.music_asset_id) === 'music' ? scene.music_asset_id : null,
    musicVolume: scene.music_volume,
    stems: kept(scene.music_stems, activeStems),
    replacesMythos: scene.replaces_mythos_layers === 1,
    level: scene.mythos_level,
    crossfadeMs: scene.crossfade_ms,
    layers: kept(scene.ambience_layers, activeLayers),
    stings: kept(scene.stings, activeStings),
    minWait: String(scene.sting_min_interval_s),
    maxWait: String(scene.sting_max_interval_s),
    scalesStings: scene.sting_mythos_scale === 1,
    spreadsStings: scene.spatial_stings === 1
  }
}

/**
 * What keeps the layers of the music that are on from staying in step: the length of their cuts, or the BPM.
 * What is unknown does not count, and half or double the BPM still meets bar by bar.
 */
export function stemsMismatch(stems: readonly SceneLayer[], assets: readonly Asset[]): 'length' | 'bpm' | null {
  const on = stems.flatMap(({ asset_id, enabled }) => (enabled === 1 ? assets.find(({ id }) => id === asset_id) ?? [] : []))
  const lengths = on.flatMap(({ start_ms, end_ms, duration_ms }) => {
    const end = end_ms ?? duration_ms
    return end === null ? [] : [end - start_ms]
  })
  const longest = Math.max(...lengths)
  const gap = longest - Math.min(...lengths)
  if (lengths.length > 1 && gap > 100 && gap > longest * 0.01) return 'length'
  const tempos = on.flatMap(({ bpm }) => bpm ?? [])
  const meet = (a: number, b: number) => Math.abs(a - b) <= 1 || Math.abs(Math.min(a, b) - Math.max(a, b) / 2) <= 1
  return tempos.some((a, i) => tempos.slice(i + 1).some((b) => !meet(a, b))) ? 'bpm' : null
}

/** Takes the sound out if it is there, or puts it in at the end. */
export function toggleLayer(layers: SceneLayer[], assetId: number): SceneLayer[] {
  const others = layers.filter(({ asset_id }) => asset_id !== assetId)
  return others.length < layers.length ? others : [...layers, { asset_id: assetId, volume: 1, enabled: 1, levels_mask: ALL_MYTHOS_MASK }]
}

export type ContinuousField = 'playlist' | 'music' | 'stems' | 'min' | 'max'
export type ContinuousFields = Omit<Extract<SceneData, { kind: 'continuous' }>, 'name' | 'notes' | 'show_in_live'>

/** What to save, or what has to be fixed first. */
export function readContinuousDraft(draft: ContinuousDraft): { fields: ContinuousFields } | { problem: string; field?: ContinuousField } {
  const { musicMode, playlistId, musicId, layers, stings } = draft
  if (musicMode === 'playlist' && playlistId === null) return { problem: t('scenes.playlistMissing'), field: 'playlist' }
  if (musicMode === 'track' && musicId === null) return { problem: t('scenes.trackMissing'), field: 'music' }
  if (musicMode === 'stems' && draft.stems.length === 0) return { problem: t('scenes.stemsMissing'), field: 'stems' }
  if (musicMode === 'keep' && draft.level === null && layers.length === 0 && stings.length === 0) return { problem: t('scenes.nothingToPlay') }
  const [min, max] = [draft.minWait, draft.maxWait].map((text) => (text.trim() === '' ? null : parseDelay(text)))
  const isWait = (ms: number | null): ms is number => ms !== null && ms >= STING_INTERVAL_S.min * 1000 && ms <= STING_INTERVAL_S.max * 1000
  if (!isWait(min)) return { problem: t('scenes.waitRange', STING_INTERVAL_S), field: 'min' }
  if (!isWait(max)) return { problem: t('scenes.waitRange', STING_INTERVAL_S), field: 'max' }
  if (max < min) return { problem: t('scenes.waitOrder'), field: 'max' }
  return {
    fields: {
      kind: 'continuous',
      music_mode: musicMode === 'stems' ? 'keep' : musicMode,
      playlist_id: musicMode === 'playlist' ? playlistId : null,
      music_asset_id: musicMode === 'track' ? musicId : null,
      music_volume: draft.musicVolume,
      use_music_stems: musicMode === 'stems' ? 1 : 0,
      music_stems: musicMode === 'stems' ? draft.stems : [],
      replaces_mythos_layers: musicMode === 'stems' && draft.replacesMythos ? 1 : 0,
      mythos_level: draft.level,
      ambience_layers: layers,
      stings,
      sting_min_interval_s: min / 1000,
      sting_max_interval_s: max / 1000,
      sting_mythos_scale: draft.scalesStings ? 1 : 0,
      spatial_stings: draft.spreadsStings ? 1 : 0,
      crossfade_ms: draft.crossfadeMs
    }
  }
}
