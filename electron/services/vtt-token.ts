import { randomBytes } from 'node:crypto'
import { SettingsRepo } from './db/repositories/settings.repo.js'

const KEY = 'vtt_token'

/** The secret of the bridge. Never log it, and never send it to the page. */
export function rotateVttToken(): string {
  const token = randomBytes(24).toString('base64url')
  SettingsRepo.setAll([[KEY, token]])
  return token
}

/** Created when somebody first needs it. */
export const readVttToken = (): string => SettingsRepo.get(KEY) ?? rotateVttToken()
