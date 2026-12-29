import { getDb } from '../connection.js'
import { copyName } from './copy-name.js'
import { reorderRows } from './reorder.js'
import type { ContinuousScene, Scene, SceneLayer, SceneStep, SequentialScene } from '../../../../src/shared/types/investigation.types.js'
import type { SceneData, SceneInput } from '../../../../src/shared/types/ipc.js'

/** The columns that only a continuous scene uses. */
type Atmosphere = Omit<ContinuousScene, keyof SequentialScene | 'ambience_layers' | 'stings' | 'music_stems'>
type SceneRow = Omit<SequentialScene, 'kind' | 'steps'> & Atmosphere & { kind: Scene['kind'] }
type LayerTable = 'scene_ambience_layers' | 'scene_stings' | 'scene_music_stems'

const ATMOSPHERE_DEFAULTS: Atmosphere = {
  music_mode: 'keep', playlist_id: null, music_asset_id: null, music_volume: 1, mythos_level: null,
  sting_min_interval_s: 20, sting_max_interval_s: 50, crossfade_ms: 2500, use_music_stems: 0, replaces_mythos_layers: 0, sting_mythos_scale: 0,
  spatial_stings: 0
}

interface StepRow {
  delay_ms: number
  kind: SceneStep['kind']
  asset_id: number | null
  level: number | null
  target_scene_id: number | null
}

/** The database guarantees that each kind has only its own columns. */
function toStep({ delay_ms, kind, asset_id, level, target_scene_id }: StepRow): SceneStep {
  return {
    delay_ms,
    kind,
    ...(asset_id !== null && { asset_id }),
    ...(level !== null && { level }),
    ...(target_scene_id !== null && { scene_id: target_scene_id })
  } as SceneStep
}

function getLayers(table: LayerTable, sceneId: number): SceneLayer[] {
  return getDb()
    .prepare(`SELECT asset_id, volume, enabled, levels_mask FROM ${table} WHERE scene_id = ? ORDER BY position ASC, id ASC`)
    .all(sceneId) as SceneLayer[]
}

function toScene({ id, investigation_id, name, notes, show_in_live, position, kind, ...row }: SceneRow): Scene {
  const base = { id, investigation_id, name, notes, show_in_live, position }
  if (kind === 'continuous') {
    return {
      ...base, kind, ...row,
      music_stems: getLayers('scene_music_stems', id), ambience_layers: getLayers('scene_ambience_layers', id), stings: getLayers('scene_stings', id)
    }
  }
  const steps = getDb()
    .prepare('SELECT delay_ms, kind, asset_id, level, target_scene_id FROM scene_steps WHERE scene_id = ? ORDER BY position ASC')
    .all(id) as StepRow[]
  return { ...base, kind, steps: steps.map(toStep) }
}

/** Runs inside the transaction of the caller. */
function replaceSteps(sceneId: number, steps: readonly SceneStep[]): void {
  const db = getDb()
  db.prepare('DELETE FROM scene_steps WHERE scene_id = ?').run(sceneId)
  const insert = db.prepare(
    'INSERT INTO scene_steps (scene_id, position, delay_ms, kind, asset_id, level, target_scene_id) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
  steps.forEach((step, position) => {
    const assetId = 'asset_id' in step ? step.asset_id : null
    const level = 'level' in step ? step.level : null
    const target = 'scene_id' in step ? step.scene_id : null
    insert.run(sceneId, position, step.delay_ms, step.kind, assetId, level, target)
  })
}

/** Runs inside the transaction of the caller. */
function replaceLayers(table: LayerTable, sceneId: number, layers: readonly SceneLayer[]): void {
  const db = getDb()
  db.prepare(`DELETE FROM ${table} WHERE scene_id = ?`).run(sceneId)
  const insert = db.prepare(`INSERT INTO ${table} (scene_id, asset_id, volume, enabled, levels_mask, position) VALUES (?, ?, ?, ?, ?, ?)`)
  layers.forEach(({ asset_id, volume, enabled, levels_mask }, position) => insert.run(sceneId, asset_id, volume, enabled, levels_mask, position))
}

/** Everything but the investigation and the place. What a scene of the other kind had goes away. */
function write(id: number, data: SceneData): Scene {
  const isContinuous = data.kind === 'continuous'
  const {
    music_mode, playlist_id, music_asset_id, music_volume, mythos_level, sting_min_interval_s, sting_max_interval_s, crossfade_ms,
    use_music_stems, replaces_mythos_layers, sting_mythos_scale, spatial_stings
  } = isContinuous ? data : ATMOSPHERE_DEFAULTS
  const { changes } = getDb()
    .prepare(`UPDATE scenes SET
        name = @name, kind = @kind, notes = COALESCE(@notes, notes), show_in_live = COALESCE(@show_in_live, show_in_live),
        music_mode = @music_mode, playlist_id = @playlist_id, music_asset_id = @music_asset_id, music_volume = @music_volume,
        mythos_level = @mythos_level, sting_min_interval_s = @sting_min_interval_s, sting_max_interval_s = @sting_max_interval_s,
        crossfade_ms = @crossfade_ms, use_music_stems = @use_music_stems, replaces_mythos_layers = @replaces_mythos_layers,
        sting_mythos_scale = @sting_mythos_scale, spatial_stings = @spatial_stings
      WHERE id = @id`)
    .run({
      id, name: data.name, kind: isContinuous ? 'continuous' : 'sequential', notes: data.notes ?? null, show_in_live: data.show_in_live ?? null,
      music_mode, playlist_id, music_asset_id, music_volume, mythos_level, sting_min_interval_s, sting_max_interval_s, crossfade_ms,
      use_music_stems, replaces_mythos_layers, sting_mythos_scale, spatial_stings
    })
  assertFound(changes, id)
  replaceSteps(id, isContinuous ? [] : data.steps)
  replaceLayers('scene_ambience_layers', id, isContinuous ? data.ambience_layers : [])
  replaceLayers('scene_stings', id, isContinuous ? data.stings : [])
  replaceLayers('scene_music_stems', id, isContinuous ? data.music_stems : [])
  return SceneRepo.get(id)
}

function assertFound(changes: number, id: number): void {
  if (changes === 0) throw new Error(`scene ${id} not found`)
}

export const SceneRepo = {
  /** In the order of the Keeper. */
  getByInvestigation(investigationId: number): Scene[] {
    const rows = getDb()
      .prepare('SELECT * FROM scenes WHERE investigation_id = ? ORDER BY position ASC, id ASC')
      .all(investigationId) as SceneRow[]
    return rows.map(toScene)
  },

  get(id: number): Scene {
    const row = getDb().prepare('SELECT * FROM scenes WHERE id = ?').get(id) as SceneRow | undefined
    if (!row) throw new Error(`scene ${id} not found`)
    return toScene(row)
  },

  create({ investigation_id, ...data }: SceneInput): Scene {
    const db = getDb()
    return db.transaction(() => {
      const { lastInsertRowid } = db
        .prepare(`INSERT INTO scenes (investigation_id, name, position)
          VALUES (@investigation_id, @name, (SELECT COALESCE(MAX(position) + 1, 0) FROM scenes WHERE investigation_id = @investigation_id))`)
        .run({ investigation_id, name: data.name })
      return write(lastInsertRowid as number, data)
    })()
  },

  update(id: number, data: SceneData): Scene {
    return getDb().transaction(() => write(id, data))()
  },

  setShowInLive(id: number, isShown: boolean): void {
    assertFound(getDb().prepare('UPDATE scenes SET show_in_live = ? WHERE id = ?').run(isShown ? 1 : 0, id).changes, id)
  },

  duplicate(id: number): Scene {
    const scene = SceneRepo.get(id)
    return SceneRepo.create({ ...scene, name: copyName(scene.name) })
  },

  /** All or nothing. */
  reorder(investigationId: number, sceneIds: readonly number[]): void {
    reorderRows('scenes', investigationId, sceneIds)
  },

  remove(id: number): void {
    assertFound(getDb().prepare('DELETE FROM scenes WHERE id = ?').run(id).changes, id)
  }
}
