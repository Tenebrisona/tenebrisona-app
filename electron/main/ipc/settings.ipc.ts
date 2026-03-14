import { ipcMain } from 'electron'
import { SettingsRepo } from '../../services/db/repositories/settings.repo.js'
import { DEFAULT_SETTINGS, MOTION_PREFERENCES } from '../../../src/shared/types/settings.types.js'
import type { AppSettings, MotionPreference } from '../../../src/shared/types/settings.types.js'
import { asNumber, asOneOf, asRecord } from './validate.js'

/** An unknown stored value, such as one from a newer version, falls back to the default. */
function readMotion(): MotionPreference {
  const stored = SettingsRepo.get('motion')
  return MOTION_PREFERENCES.find((option) => option === stored) ?? DEFAULT_SETTINGS.motion
}

function readMasterVolume(): number {
  const stored = Number(SettingsRepo.get('masterVolume') ?? NaN)
  return stored >= 0 && stored <= 1 ? stored : DEFAULT_SETTINGS.masterVolume
}

export function registerSettingsHandlers(): void {
  ipcMain.handle('settings:get', (): AppSettings => ({ motion: readMotion(), masterVolume: readMasterVolume() }))

  ipcMain.handle('settings:update', (_event, value: unknown) => {
    const data = asRecord(value, 'settings')
    const motion = data.motion === undefined ? null : asOneOf(data.motion, 'motion', MOTION_PREFERENCES)
    const masterVolume = data.masterVolume === undefined ? null : asNumber(data.masterVolume, 'masterVolume', 0, 1)
    if (motion !== null) SettingsRepo.set('motion', motion)
    if (masterVolume !== null) SettingsRepo.set('masterVolume', String(masterVolume))
  })
}
