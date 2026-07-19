import { getLocale, t } from '../../shared/i18n'
import type { Locale } from '../../shared/i18n'
import { hasTag } from '../../shared/tags'
import { isTrimmed } from '../../shared/trim'
import type { Trim } from '../../shared/trim'
import type { Asset, AssetType } from '../../shared/types/investigation.types'
import { formatTime } from './editor'

/** In the order of the screens. */
export const ASSET_TYPES: readonly AssetType[] = ['music', 'ambience', 'sfx', 'voice']

export const typeLabel = (type: AssetType): string => t(`library.type.${type}`)

export interface SoundFilters {
  query: string
  type: AssetType | 'all'
  /** Null for any tag. */
  tag: string | null
}

export const NO_FILTERS: SoundFilters = { query: '', type: 'all', tag: null }

/** One-shots, which are decoded into memory. The others play in a loop. */
export function isEffect(type: AssetType): boolean {
  return type === 'sfx' || type === 'voice'
}

/** Only effects show tags. A sound that became music keeps its old ones out of sight. */
export function tagsOf({ type, tags }: Pick<Asset, 'type' | 'tags'>): string[] {
  return isEffect(type) ? tags : []
}

/** Lets "orgao" find "Órgão". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/** Every word of the query must be in the title or in a tag. */
export function filterSounds(assets: readonly Asset[], { query, type, tag }: SoundFilters): Asset[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  return assets.filter((asset) => {
    if (type !== 'all' && asset.type !== type) return false
    const tags = tagsOf(asset)
    if (tag !== null && !hasTag({ tags }, tag)) return false
    if (words.length === 0) return true
    const texts = [asset.title, ...tags].map(fold)
    return words.every((word) => texts.some((text) => text.includes(word)))
  })
}

export function sortByTitle(assets: readonly Asset[], locale: Locale = getLocale()): Asset[] {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
  return [...assets].sort((a, b) => collator.compare(a.title, b.title) || a.id - b.id)
}

export function countSounds(count: number): string {
  // Without grouping: "2000 sons", not "2.000 sons"
  return t(count === 1 ? 'library.sounds_one' : 'library.sounds_other', { count })
}

/** "a, b, c e mais 4", so that a large import does not fill the screen. */
export function listNames(names: readonly string[], shown = 3): string {
  const rest = names.length - shown
  const list = names.slice(0, shown).join(', ')
  return rest > 0 ? t('library.andMore', { names: list, count: rest }) : list
}

export function cutLabel({ start_ms, end_ms }: Trim): string {
  const time = (ms: number) => formatTime(ms, { compact: true })
  return end_ms === null
    ? t('library.cutToEnd', { start: time(start_ms) })
    : t('library.cutRange', { start: time(start_ms), end: time(end_ms) })
}

/** What the Keeper set on this sound and cannot get back after removing it. */
export function describeLosses(asset: Asset): string[] {
  const tags = tagsOf(asset)
  return [
    isTrimmed(asset) && t('library.lossCut'),
    asset.volume !== 1 && t('library.lossVolume', { percent: Math.round(asset.volume * 100) }),
    asset.bpm !== null && t('library.lossBpm'),
    asset.key !== null && t('library.lossKey'),
    tags.length > 0 && t('library.lossTags', { tags: tags.join(', ') })
  ].filter((loss) => loss !== false)
}
