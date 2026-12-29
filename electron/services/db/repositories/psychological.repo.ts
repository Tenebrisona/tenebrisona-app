import { getDb } from '../connection.js'
import { BOUT_EFFECT_RANGES, BOUT_RHYTHMS, BOUT_SPATIAL_PATHS, defaultBoutEffect, STING_MOMENTS, STINGER_POOL_IDS } from '../../../../src/shared/psychological.js'
import type {
  BoutEffect, BoutEffectUpdate, PsychologicalConfig, Stinger, StingerPoolId, StingerUpdate
} from '../../../../src/shared/psychological.js'
import { BOUT_KINDS } from '../../../../src/shared/types/sanity.types.js'
import type { BoutKind } from '../../../../src/shared/types/sanity.types.js'

type StingerRow = Omit<Stinger, 'enabled'> & { enabled: 0 | 1 }

const SELECT_STINGER = 'SELECT id, pool_id, asset_id, enabled, volume, moment FROM psychological_stingers'
const toStinger = (row: StingerRow): Stinger => ({
  ...row, enabled: row.enabled === 1, moment: STING_MOMENTS.includes(row.moment) ? row.moment : 'any'
})
const NUMBERS = Object.keys(BOUT_EFFECT_RANGES) as (keyof typeof BOUT_EFFECT_RANGES)[]

/** A stored number that is no longer valid, as after a change of range, falls back to the default. */
function toEffect(kind: BoutKind, row: BoutEffect | undefined): BoutEffect {
  const effect = defaultBoutEffect(kind)
  if (!row) return effect
  for (const id of NUMBERS) {
    const { min, max } = BOUT_EFFECT_RANGES[id]
    if (row[id] >= min && row[id] <= max) effect[id] = row[id]
  }
  // A database of a newer version may have ways that this one does not know
  if (BOUT_SPATIAL_PATHS.includes(row.spatial_path)) effect.spatial_path = row.spatial_path
  if (BOUT_RHYTHMS.includes(row.rhythm)) effect.rhythm = row.rhythm
  return effect.min_interval_s <= effect.max_interval_s ? effect : { ...effect, max_interval_s: effect.min_interval_s }
}

export const PsychologicalRepo = {
  getAll(): PsychologicalConfig {
    const stingers = getDb().prepare(`${SELECT_STINGER} ORDER BY id`).all() as StingerRow[]
    return {
      bouts: BOUT_KINDS.map((kind) => PsychologicalRepo.getBout(kind)),
      // A database of a newer version may have pools that this one does not know
      stingers: stingers.filter(({ pool_id }) => STINGER_POOL_IDS.includes(pool_id)).map(toStinger)
    }
  },

  getBout(kind: BoutKind): BoutEffect {
    return toEffect(kind, getDb().prepare('SELECT * FROM bout_effect_configs WHERE kind = ?').get(kind) as BoutEffect | undefined)
  },

  updateBout(kind: BoutKind, data: BoutEffectUpdate): BoutEffect {
    const next = { ...PsychologicalRepo.getBout(kind), ...data }
    getDb()
      .prepare(`INSERT OR REPLACE INTO bout_effect_configs
        (kind, level, cutoff_hz, distortion, min_interval_s, max_interval_s, spatial_path, rhythm, first_wait_s) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(kind, next.level, next.cutoff_hz, next.distortion, next.min_interval_s, next.max_interval_s, next.spatial_path, next.rhythm, next.first_wait_s)
    return PsychologicalRepo.getBout(kind)
  },

  reset(poolId: StingerPoolId): void {
    const db = getDb()
    db.transaction(() => {
      db.prepare('DELETE FROM bout_effect_configs WHERE kind = ?').run(poolId)
      db.prepare('DELETE FROM psychological_stingers WHERE pool_id = ?').run(poolId)
    })()
  },

  resetAll(): void {
    getDb().transaction(() => STINGER_POOL_IDS.forEach((poolId) => PsychologicalRepo.reset(poolId)))()
  },

  getStinger(id: number): Stinger | undefined {
    const row = getDb().prepare(`${SELECT_STINGER} WHERE id = ?`).get(id) as StingerRow | undefined
    return row && toStinger(row)
  },

  countStingers(poolId: StingerPoolId): number {
    return getDb().prepare('SELECT COUNT(*) FROM psychological_stingers WHERE pool_id = ?').pluck().get(poolId) as number
  },

  findStinger(poolId: StingerPoolId, assetId: number): Stinger | undefined {
    const row = getDb().prepare(`${SELECT_STINGER} WHERE pool_id = ? AND asset_id = ?`).get(poolId, assetId) as StingerRow | undefined
    return row && toStinger(row)
  },

  addStinger(poolId: StingerPoolId, assetId: number): Stinger {
    const { lastInsertRowid } = getDb()
      .prepare('INSERT INTO psychological_stingers (pool_id, asset_id) VALUES (?, ?)').run(poolId, assetId)
    return PsychologicalRepo.getStinger(lastInsertRowid as number)!
  },

  /** Omitted fields keep their value. */
  updateStinger(id: number, { enabled, volume, moment }: StingerUpdate): Stinger {
    const { changes } = getDb()
      .prepare('UPDATE psychological_stingers SET enabled = COALESCE(?, enabled), volume = COALESCE(?, volume), moment = COALESCE(?, moment) WHERE id = ?')
      .run(enabled === undefined ? null : Number(enabled), volume ?? null, moment ?? null, id)
    if (changes === 0) throw new Error(`stinger ${id} not found`)
    return PsychologicalRepo.getStinger(id)!
  },

  removeStinger(id: number): void {
    getDb().prepare('DELETE FROM psychological_stingers WHERE id = ?').run(id)
  }
}
