import type { Locale } from './locales.js'

/** What to speak before the choice of the Keeper can be read, from the language of the computer, such as `pt-PT`. */
export const localeForSystem = (tag: string): Locale => (/^pt\b/i.test(tag) ? 'pt-BR' : 'en-US')
