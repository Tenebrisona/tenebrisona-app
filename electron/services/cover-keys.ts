import { safeStorage } from 'electron'
import { SettingsRepo } from './db/repositories/settings.repo.js'
import { COVER_KEY_PROVIDERS } from '../../src/shared/types/ipc.js'
import type { CoverKeyProvider, CoverKeys } from '../../src/shared/types/ipc.js'

/** The keys that the Keeper pasted. They never go to the page or to a log. */

const settingOf = (provider: CoverKeyProvider): string => `cover_key_${provider}`
/** Tells a key that the system encrypted from one in a system that cannot. */
const ENCRYPTED = 'safe:'

export function getCoverKey(provider: CoverKeyProvider): string | null {
  const stored = SettingsRepo.get(settingOf(provider))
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
export function setCoverKey(provider: CoverKeyProvider, key: string | null): void {
  // It goes in a header or in an address, where a space or a line break would be something else
  if (key !== null && !/^[\w-]+$/.test(key)) throw new TypeError('key has characters that no provider uses')
  const stored = key === null ? '' : safeStorage.isEncryptionAvailable() ? ENCRYPTED + safeStorage.encryptString(key).toString('base64') : key
  SettingsRepo.setAll([[settingOf(provider), stored]])
}

export const hasCoverKeys = (): CoverKeys =>
  Object.fromEntries(COVER_KEY_PROVIDERS.map((provider) => [provider, getCoverKey(provider) !== null])) as CoverKeys
