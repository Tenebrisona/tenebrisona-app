import { ipcMain } from 'electron'
import { SceneRepo } from '../../services/db/repositories/scene.repo.js'
import {
  ALL_MYTHOS_MASK, SCENE_CROSSFADE_MS, SCENE_KINDS, SCENE_MAX_DELAY_MS, SCENE_MAX_LAYERS, SCENE_MAX_STEMS, SCENE_MAX_STEPS, SCENE_MAX_STINGS, SCENE_MUSIC_MODES, SCENE_NOTES_MAX_LENGTH,
  SCENE_STEP_KINDS, STING_INTERVAL_S
} from '../../../src/shared/types/investigation.types.js'
import type { SceneLayer, SceneStep } from '../../../src/shared/types/investigation.types.js'
import type { MythosLevel } from '../../../src/shared/types/audio.types.js'
import type { SceneData } from '../../../src/shared/types/ipc.js'
import { PlaylistRepo } from '../../services/db/repositories/playlist.repo.js'
import { MAX_BATCH } from '../../../src/shared/asset-metadata.js'
import { asBoolean, asFlag, asId, asIds, asInteger, asNumber, asOneOf, asOptionalText, asRecord, asText } from './validate.js'

/** `sceneId` is null for a new one. */
function asStep(value: unknown, investigationId: number, sceneId: number | null): SceneStep {
  const data = asRecord(value, 'step')
  const delay_ms = asInteger(data.delay_ms, 'delay_ms', 0, SCENE_MAX_DELAY_MS)
  const kind = asOneOf(data.kind, 'kind', SCENE_STEP_KINDS)
  switch (kind) {
    case 'effect':
    case 'loop_start':
    case 'loop_stop':
      return { delay_ms, kind, asset_id: asId(data.asset_id, 'asset_id') }
    case 'level':
      return { delay_ms, kind, level: asInteger(data.level, 'level', 1, 3) as MythosLevel }
    case 'atmosphere': {
      const scene_id = asId(data.scene_id, 'scene_id')
      const target = SceneRepo.get(scene_id)
      if (scene_id === sceneId || target.kind !== 'continuous' || target.investigation_id !== investigationId) {
        throw new TypeError('scene_id must be another scene, continuous and of the same investigation')
      }
      return { delay_ms, kind, scene_id }
    }
    case 'cue':
      return { delay_ms: 0, kind }
    default:
      return { delay_ms, kind }
  }
}

function asLayers(value: unknown, name: string, max: number): SceneLayer[] {
  if (!Array.isArray(value) || value.length > max) throw new TypeError(`${name} must be a list with up to ${max} sounds`)
  const layers = value.map((item): SceneLayer => {
    const data = asRecord(item, name)
    return {
      asset_id: asId(data.asset_id, 'asset_id'),
      volume: asNumber(data.volume, 'volume', 0, 1),
      enabled: asFlag(data.enabled, 'enabled'),
      levels_mask: data.levels_mask === undefined ? ALL_MYTHOS_MASK : asInteger(data.levels_mask, 'levels_mask', 1, ALL_MYTHOS_MASK)
    }
  })
  if (new Set(layers.map(({ asset_id }) => asset_id)).size !== layers.length) throw new TypeError(`${name} must not repeat a sound`)
  return layers
}

/** Left out, it is off: a scene made before it existed is the same as ever. */
const asOption = (value: unknown, name: string) => (value === undefined ? 0 : asFlag(value, name))

function parseContinuous(data: Record<string, unknown>, investigationId: number): Omit<Extract<SceneData, { kind: 'continuous' }>, 'name'> {
  const music_mode = asOneOf(data.music_mode, 'music_mode', SCENE_MUSIC_MODES)
  const { min, max } = STING_INTERVAL_S
  const sting_min_interval_s = asNumber(data.sting_min_interval_s, 'sting_min_interval_s', min, max)
  const use_music_stems = asOption(data.use_music_stems, 'use_music_stems')
  // Null when what it played is gone: the rest of the scene can still be saved
  const playlist_id = music_mode === 'playlist' && data.playlist_id !== null ? asId(data.playlist_id, 'playlist_id') : null
  if (playlist_id !== null && PlaylistRepo.get(playlist_id).investigation_id !== investigationId) {
    throw new TypeError('playlist_id must be of the same investigation')
  }
  return {
    kind: 'continuous',
    music_mode,
    playlist_id,
    music_asset_id: music_mode === 'track' && data.music_asset_id !== null ? asId(data.music_asset_id, 'music_asset_id') : null,
    music_volume: asNumber(data.music_volume, 'music_volume', 0, 1),
    use_music_stems,
    // What is not heard is not kept, as with the track and the playlist
    music_stems: use_music_stems === 1 ? asLayers(data.music_stems, 'music_stems', SCENE_MAX_STEMS) : [],
    replaces_mythos_layers: asOption(data.replaces_mythos_layers, 'replaces_mythos_layers'),
    mythos_level: data.mythos_level === null ? null : (asInteger(data.mythos_level, 'mythos_level', 1, 3) as MythosLevel),
    ambience_layers: asLayers(data.ambience_layers, 'ambience_layers', SCENE_MAX_LAYERS),
    stings: asLayers(data.stings, 'stings', SCENE_MAX_STINGS),
    sting_min_interval_s,
    sting_max_interval_s: asNumber(data.sting_max_interval_s, 'sting_max_interval_s', sting_min_interval_s, max),
    sting_mythos_scale: asOption(data.sting_mythos_scale, 'sting_mythos_scale'),
    spatial_stings: asOption(data.spatial_stings, 'spatial_stings'),
    crossfade_ms: asInteger(data.crossfade_ms, 'crossfade_ms', SCENE_CROSSFADE_MS.min, SCENE_CROSSFADE_MS.max)
  }
}

function parseSceneData(data: Record<string, unknown>, investigationId: number, sceneId: number | null = null): SceneData {
  const base = {
    name: asText(data.name, 'name'),
    ...(data.notes !== undefined && { notes: asOptionalText(data.notes, 'notes', SCENE_NOTES_MAX_LENGTH) }),
    ...(data.show_in_live !== undefined && { show_in_live: asFlag(data.show_in_live, 'show_in_live') })
  }
  const kind = data.kind === undefined ? 'sequential' : asOneOf(data.kind, 'kind', SCENE_KINDS)
  if (kind === 'continuous') return { ...base, ...parseContinuous(data, investigationId) }
  const { steps } = data
  if (!Array.isArray(steps) || steps.length === 0 || steps.length > SCENE_MAX_STEPS) {
    throw new TypeError(`steps must be a list with 1 to ${SCENE_MAX_STEPS} steps`)
  }
  return { ...base, kind, steps: steps.map((step) => asStep(step, investigationId, sceneId)) }
}

export function registerSceneHandlers(): void {
  ipcMain.handle('scene:getByInvestigation', (_event, investigationId: unknown) => {
    return SceneRepo.getByInvestigation(asId(investigationId, 'investigation_id'))
  })

  ipcMain.handle('scene:create', (_event, value: unknown) => {
    const data = asRecord(value, 'scene')
    const investigation_id = asId(data.investigation_id, 'investigation_id')
    return SceneRepo.create({ investigation_id, ...parseSceneData(data, investigation_id) })
  })

  ipcMain.handle('scene:update', (_event, id: unknown, value: unknown) => {
    const { investigation_id } = SceneRepo.get(asId(id))
    return SceneRepo.update(asId(id), parseSceneData(asRecord(value, 'scene'), investigation_id, asId(id)))
  })

  ipcMain.handle('scene:delete', (_event, id: unknown) => {
    return SceneRepo.remove(asId(id))
  })

  ipcMain.handle('scene:reorder', (_event, investigationId: unknown, sceneIds: unknown) =>
    SceneRepo.reorder(asId(investigationId, 'investigation_id'), asIds(sceneIds, 'sceneIds', MAX_BATCH)))

  ipcMain.handle('scene:setShowInLive', (_event, id: unknown, isShown: unknown) =>
    SceneRepo.setShowInLive(asId(id), asBoolean(isShown, 'isShown')))

  ipcMain.handle('scene:duplicate', (_event, id: unknown) => SceneRepo.duplicate(asId(id)))
}
