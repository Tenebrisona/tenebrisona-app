import { getDb } from '../connection.js'
import { defaultNativeSound, MAX_NATIVE_VOLUME, NATIVE_SOUND_IDS, NATIVE_SOUND_RULES } from '../../../../src/shared/native-sounds.js'
import type { NativeSoundConfig, NativeSoundId, NativeSoundUpdate } from '../../../../src/shared/native-sounds.js'

interface ConfigRow {
  slot_id: string
  mode: NativeSoundConfig['mode']
  custom_asset_id: number | null
  volume: number
  dsp_params_json: string
  enabled: 0 | 1
}

function readParams(json: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(json)
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** A stored number that is no longer valid, as after a change of range, falls back to the default. */
const inRange = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && value >= min && value <= max ? value : fallback

function toConfig(slot_id: NativeSoundId, row: ConfigRow | undefined): NativeSoundConfig {
  const defaults = defaultNativeSound(slot_id)
  if (!row) return defaults
  const stored = readParams(row.dsp_params_json)
  return {
    slot_id,
    // The asset may have been removed from the library since then
    mode: row.custom_asset_id === null ? 'synthetic' : row.mode,
    custom_asset_id: row.custom_asset_id,
    volume: inRange(row.volume, 0, MAX_NATIVE_VOLUME, defaults.volume),
    enabled: row.enabled === 1,
    dsp_params: Object.fromEntries(NATIVE_SOUND_RULES[slot_id].params.map(({ id, min, max, default: fallback }) =>
      [id, inRange(stored[id], min, max, fallback)]))
  }
}

export const NativeSoundRepo = {
  /** Every slot, in the order of NATIVE_SOUND_IDS. */
  getAll(): NativeSoundConfig[] {
    const rows = getDb().prepare('SELECT * FROM native_sound_configs').all() as ConfigRow[]
    const bySlot = new Map(rows.map((row) => [row.slot_id, row]))
    return NATIVE_SOUND_IDS.map((id) => toConfig(id, bySlot.get(id)))
  },

  get(slotId: NativeSoundId): NativeSoundConfig {
    const row = getDb().prepare('SELECT * FROM native_sound_configs WHERE slot_id = ?').get(slotId) as ConfigRow | undefined
    return toConfig(slotId, row)
  },

  isCustomized(slotId: NativeSoundId): boolean {
    return getDb().prepare('SELECT 1 FROM native_sound_configs WHERE slot_id = ?').get(slotId) !== undefined
  },

  update(slotId: NativeSoundId, data: NativeSoundUpdate): NativeSoundConfig {
    const current = NativeSoundRepo.get(slotId)
    const next = { ...current, ...data, dsp_params: { ...current.dsp_params, ...data.dsp_params } }
    getDb()
      .prepare(`INSERT OR REPLACE INTO native_sound_configs
        (slot_id, mode, custom_asset_id, volume, dsp_params_json, enabled) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(slotId, next.mode, next.custom_asset_id, next.volume, JSON.stringify(next.dsp_params), next.enabled ? 1 : 0)
    return NativeSoundRepo.get(slotId)
  },

  reset(slotId: NativeSoundId): void {
    getDb().prepare('DELETE FROM native_sound_configs WHERE slot_id = ?').run(slotId)
  },

  resetAll(): void {
    getDb().prepare('DELETE FROM native_sound_configs').run()
  }
}
