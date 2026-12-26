import { readSecret, writeSecret } from './secret-setting.js'
import { COVER_KEY_PROVIDERS } from '../../src/shared/types/ipc.js'
import type { CoverKeyProvider, CoverKeys } from '../../src/shared/types/ipc.js'

const settingOf = (provider: CoverKeyProvider): string => `cover_key_${provider}`

export const getCoverKey = (provider: CoverKeyProvider): string | null => readSecret(settingOf(provider))

/** Null removes it. */
export function setCoverKey(provider: CoverKeyProvider, key: string | null): void {
  // It goes in a header or in an address, where a space or a line break would be something else
  if (key !== null && !/^[\w-]+$/.test(key)) throw new TypeError('key has characters that no provider uses')
  writeSecret(settingOf(provider), key)
}

export const hasCoverKeys = (): CoverKeys =>
  Object.fromEntries(COVER_KEY_PROVIDERS.map((provider) => [provider, getCoverKey(provider) !== null])) as CoverKeys
