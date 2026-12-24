import { getLocale } from './i18n/index.js'
import type { Locale } from './i18n/index.js'

export const TAG_MAX_LENGTH = 30
export const MAX_TAGS = 12

/** "Tiros" and " tiros " are the same tag. */
export function tagKey(tag: string): string {
  return tag.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR')
}

/**
 * Cleans a list of tags: no blanks and no repeats. A tag that is already in use
 * keeps its known spelling, so the soundboard does not show it twice.
 */
export function normalizeTags(tags: readonly string[], known: readonly string[] = []): string[] {
  const spelling = new Map(known.map((tag) => [tagKey(tag), tag]))
  const result = new Map<string, string>()
  for (const tag of tags) {
    const key = tagKey(tag)
    if (key !== '' && !result.has(key)) result.set(key, spelling.get(key) ?? tag.trim().replace(/\s+/g, ' '))
  }
  return [...result.values()]
}

/** Every tag in use, once each, in alphabetical order. */
export function listTags(assets: readonly { tags: readonly string[] }[], locale: Locale = getLocale()): string[] {
  return normalizeTags(assets.flatMap((asset) => asset.tags)).sort((a, b) => a.localeCompare(b, locale))
}

export function hasTag(asset: { tags: readonly string[] }, tag: string): boolean {
  return asset.tags.some((other) => tagKey(other) === tagKey(tag))
}
