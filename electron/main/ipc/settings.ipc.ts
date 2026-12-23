import { ipcMain } from 'electron'
import { SettingsRepo } from '../../services/db/repositories/settings.repo.js'
import {
  DEFAULT_SETTINGS, DUCKING_REDUCTION_DB, DUCKING_THRESHOLD_DB, MAX_VOICE_VOLUME, MOTION_PREFERENCES, SHORTCUT_MODES
} from '../../../src/shared/types/settings.types.js'
import { GROUP_SANITY_MODES } from '../../../src/shared/types/sanity.types.js'
import { LOCALES, setLocale } from '../../../src/shared/i18n/index.js'
import type { AppSettings } from '../../../src/shared/types/settings.types.js'
import { asBoolean, asId, asNumber, asOneOf, asRecord } from './validate.js'

interface Field<T> {
  /** In the settings table. */
  key: string
  /** From the text in the table, still not checked. */
  read: (stored: string) => unknown
  check: (value: unknown, name: string) => T
}

const oneOf = <const T extends string>(key: string, options: readonly T[]): Field<T> =>
  ({ key, read: (stored) => stored, check: (value, name) => asOneOf(value, name, options) })
const number = (key: string, min: number, max: number): Field<number> =>
  ({ key, read: (stored) => (stored.trim() === '' ? NaN : Number(stored)), check: (value, name) => asNumber(value, name, min, max) })
const boolean = (key: string): Field<boolean> =>
  ({ key, read: (stored) => (stored === 'true' ? true : stored === 'false' ? false : stored), check: asBoolean })
const optionalId = (key: string): Field<number | null> => ({
  key,
  read: (stored) => (stored === 'null' ? null : Number(stored)),
  check: (value, name) => (value === null ? null : asId(value, name))
})

const FIELDS: { [K in keyof AppSettings]: Field<AppSettings[K]> } = {
  motion: oneOf('motion', MOTION_PREFERENCES),
  masterVolume: number('masterVolume', 0, 1),
  voiceVolume: number('voiceVolume', 0, MAX_VOICE_VOLUME),
  singleKeyShortcuts: oneOf('single_key_shortcuts', SHORTCUT_MODES),
  voiceDuckingEnabled: boolean('voice_ducking_enabled'),
  voiceDuckingThresholdDb: number('voice_ducking_threshold_db', DUCKING_THRESHOLD_DB.min, DUCKING_THRESHOLD_DB.max),
  voiceDuckingReductionDb: number('voice_ducking_reduction_db', DUCKING_REDUCTION_DB.min, DUCKING_REDUCTION_DB.max),
  copyImportsToLibrary: boolean('copy_imports_to_library'),
  groupSanityMode: oneOf('group_sanity_mode', GROUP_SANITY_MODES),
  locale: oneOf('locale', LOCALES),
  menuMusicEnabled: boolean('menu_music_enabled'),
  menuMusicVolume: number('menu_music_volume', 0, 1),
  uiSoundsEnabled: boolean('ui_sounds_enabled'),
  analogGrainEnabled: boolean('analog_grain_enabled'),
  lastInvestigationId: optionalId('last_investigation_id')
}
const NAMES = Object.keys(FIELDS) as (keyof AppSettings)[]

/** An unknown stored value, such as one from a newer version, falls back to the default. */
function readField(name: keyof AppSettings): AppSettings[keyof AppSettings] {
  const { key, read, check } = FIELDS[name]
  const stored = SettingsRepo.get(key)
  if (stored === undefined) return DEFAULT_SETTINGS[name]
  try {
    return check(read(stored), name)
  } catch {
    return DEFAULT_SETTINGS[name]
  }
}

export const readSettings = (): AppSettings =>
  Object.fromEntries(NAMES.map((name) => [name, readField(name)])) as unknown as AppSettings

export function registerSettingsHandlers(): void {
  ipcMain.handle('settings:get', () => {
    const settings = readSettings()
    // The dialogs and the exported files follow the interface
    setLocale(settings.locale)
    return settings
  })

  ipcMain.handle('settings:update', (_event, value: unknown) => {
    const data = asRecord(value, 'settings')
    const changes = NAMES
      .filter((name) => data[name] !== undefined)
      .map((name): [string, string] => [FIELDS[name].key, String(FIELDS[name].check(data[name], name))])
    SettingsRepo.setAll(changes)
    if (data.locale !== undefined) setLocale(FIELDS.locale.check(data.locale, 'locale'))
  })
}
