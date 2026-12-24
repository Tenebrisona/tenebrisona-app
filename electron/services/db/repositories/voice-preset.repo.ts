import { getDb } from '../connection.js'
import { VOICE_PARAM_IDS, VOICE_TEXT_IDS } from '../../../../src/shared/voice-presets.js'
import type { CustomVoiceData, CustomVoicePreset } from '../../../../src/shared/voice-presets.js'

type PresetRow = Omit<CustomVoicePreset, 'quick_knobs'> & { quick_knobs: string }

/** A damaged row comes without quick controls: the studio shows it as broken, instead of losing every voice with it. */
function toPreset(row: PresetRow): CustomVoicePreset {
  try {
    return { ...row, quick_knobs: JSON.parse(row.quick_knobs) as CustomVoicePreset['quick_knobs'] }
  } catch {
    return { ...row, quick_knobs: [] }
  }
}

/** Column names come from this list, never from the caller. */
const COLUMNS = ['name', 'quick_knobs', ...VOICE_TEXT_IDS, ...VOICE_PARAM_IDS] as const
const valuesOf = (data: CustomVoiceData) =>
  COLUMNS.map((column) => (column === 'quick_knobs' ? JSON.stringify(data.quick_knobs) : data[column]))

function getById(id: number): CustomVoicePreset {
  const row = getDb().prepare('SELECT * FROM voice_presets WHERE id = ?').get(id) as PresetRow | undefined
  if (!row) throw new Error(`voice preset ${id} not found`)
  return toPreset(row)
}

/** Only the voices that the Keeper created: the native ones are in src/audio/voice-presets.ts. */
export const VoicePresetRepo = {
  /** Throws when it does not exist. */
  get: getById,

  /** Oldest first. */
  getAll(): CustomVoicePreset[] {
    return (getDb().prepare('SELECT * FROM voice_presets ORDER BY id ASC').all() as PresetRow[]).map(toPreset)
  },

  create(data: CustomVoiceData): CustomVoicePreset {
    const { lastInsertRowid } = getDb()
      .prepare(`INSERT INTO voice_presets (${COLUMNS.join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`)
      .run(...valuesOf(data))
    return getById(lastInsertRowid as number)
  },

  /** Omitted fields keep their value. */
  update(id: number, data: Partial<CustomVoiceData>): CustomVoicePreset {
    const next = { ...getById(id), ...data }
    getDb()
      .prepare(`UPDATE voice_presets SET ${COLUMNS.map((column) => `${column} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
      .run(...valuesOf(next), id)
    return getById(id)
  },

  remove(id: number): void {
    const { changes } = getDb().prepare('DELETE FROM voice_presets WHERE id = ?').run(id)
    if (changes === 0) throw new Error(`voice preset ${id} not found`)
  }
}
