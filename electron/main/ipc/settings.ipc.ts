import { ipcMain } from 'electron'
import { SettingsRepo } from '../../services/db/repositories/settings.repo.js'
import { DEFAULT_SETTINGS, MOTION_PREFERENCES } from '../../../src/shared/types/settings.types.js'
import type { AppSettings, MotionPreference } from '../../../src/shared/types/settings.types.js'
import { asOneOf, asRecord } from './validate.js'

/** An unknown stored value, such as one from a newer version, falls back to the default. */
function readMotion(): MotionPreference {
  const stored = SettingsRepo.get('motion')
  return MOTION_PREFERENCES.find((option) => option === stored) ?? DEFAULT_SETTINGS.motion
}

export function registerSettingsHandlers(): void {
  ipcMain.handle('settings:get', (): AppSettings => ({ motion: readMotion() }))

  ipcMain.handle('settings:update', (_event, value: unknown) => {
    const data = asRecord(value, 'settings')
    if (data.motion !== undefined) SettingsRepo.set('motion', asOneOf(data.motion, 'motion', MOTION_PREFERENCES))
  })
}
