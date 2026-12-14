import { safeStorage } from 'electron'
import { SettingsRepo } from './db/repositories/settings.repo.js'

/** Secrets that the Keeper pasted. They never go to the page or to a log. */

/** Tells a secret that the system encrypted from one in a system that cannot. */
const ENCRYPTED = 'safe:'

export function readSecret(setting: string): string | null {
  const stored = SettingsRepo.get(setting)
  if (!stored) return null
  if (!stored.startsWith(ENCRYPTED)) return stored
  try {
    return safeStorage.decryptString(Buffer.from(stored.slice(ENCRYPTED.length), 'base64'))
  } catch {
    // The database came from another computer or from another user
    return null
  }
}

/** Null removes it. */
export function writeSecret(setting: string, secret: string | null): void {
  const stored = secret === null ? '' : safeStorage.isEncryptionAvailable() ? ENCRYPTED + safeStorage.encryptString(secret).toString('base64') : secret
  SettingsRepo.setAll([[setting, stored]])
}
