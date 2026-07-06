/** The first one is the base: its messages define the keys. */
export const LOCALES = ['pt-BR', 'en-US'] as const
export type Locale = (typeof LOCALES)[number]
