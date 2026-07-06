import { useSyncExternalStore } from 'react'
import { getLocale, subscribeLocale } from './index'
import type { Locale } from './index'

/** Every component that shows text calls this, to render again when the language changes. */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale)
}
