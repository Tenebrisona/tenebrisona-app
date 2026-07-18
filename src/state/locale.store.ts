import { getLocale, setLocale } from '../shared/i18n'
import type { Locale } from '../shared/i18n'
import { localeForSystem } from '../shared/i18n/system-locale'

function apply(locale: Locale): void {
  setLocale(locale)
  document.documentElement.lang = locale
}

/** Speaks the language of the computer if the settings cannot be read, as when the database does not open. */
export async function loadLocale(): Promise<void> {
  try {
    apply((await window.api.getSettings()).locale)
  } catch (error) {
    console.error('Could not load the language', error)
    apply(localeForSystem(navigator.language))
  }
}

/** Applies at once, and goes back and rejects if it cannot be saved. */
export async function saveLocale(locale: Locale): Promise<void> {
  const previous = getLocale()
  apply(locale)
  try {
    await window.api.updateSettings({ locale })
  } catch (error) {
    apply(previous)
    throw error
  }
}
