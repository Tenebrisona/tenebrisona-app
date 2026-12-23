import { enUS } from './en-US/index.js'
import { LOCALES } from './locales.js'
import type { Locale } from './locales.js'
import { ptBR } from './pt-BR/index.js'
import type { Args, MessageKey, Messages, ParamsOf, PluralKey, PluralParamsOf } from './types.js'

export { LOCALES }
export type { Locale, MessageKey }

/** Another language is one more entry here and in LOCALES. */
export const MESSAGES: Record<Locale, Messages> = { 'pt-BR': ptBR, 'en-US': enUS }

let locale: Locale = LOCALES[0]
const listeners = new Set<() => void>()

export const getLocale = (): Locale => locale

/** The main process and the page have one each. In the page, only src/state/locale.store.ts calls it. */
export function setLocale(next: Locale): void {
  if (next === locale) return
  locale = next
  for (const listener of listeners) listener()
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function format(key: string, params: Record<string, string | number>): string {
  const dot = key.indexOf('.')
  const namespace: Record<string, string> = MESSAGES[locale][key.slice(0, dot) as keyof Messages]
  return namespace[key.slice(dot + 1)].replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]))
}

/**
 * The text in the current language. Call it while rendering, or when the message is made: a text
 * kept in a constant or in a store would stay in the language of that moment.
 */
export function t<K extends MessageKey>(key: K, ...[params]: Args<ParamsOf<K>>): string {
  return format(key, params ?? {})
}

/** Picks `key_one` or `key_other`. Both can use `{count}`. */
export function tn<K extends PluralKey>(key: K, count: number, ...[params]: Args<PluralParamsOf<K>>): string {
  return format(`${key}_${count === 1 ? 'one' : 'other'}`, { ...params, count: formatNumber(count) })
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale, options).format(value)
}

export function formatDate(value: Date, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, options).format(value)
}
