import { hasTag, listTags } from '../../shared/tags'
import { t } from '../../shared/i18n'

export type TagFilter = 'all' | 'untagged' | `tag:${string}`

type Tagged = { tags: readonly string[] }

/** The filters; none when nothing is tagged. */
export function tagFilters(assets: readonly Tagged[]): { value: TagFilter; label: string }[] {
  const tags = listTags(assets)
  if (tags.length === 0) return []
  return [
    { value: 'all', label: t('sounds.allTags') },
    ...tags.map((tag) => ({ value: `tag:${tag}` as const, label: tag })),
    ...(assets.some((asset) => asset.tags.length === 0) ? [{ value: 'untagged' as const, label: t('sounds.untagged') }] : [])
  ]
}

export function filterByTag<T extends Tagged>(assets: readonly T[], filter: TagFilter): T[] {
  return assets.filter((asset) => {
    if (filter === 'all') return true
    if (filter === 'untagged') return asset.tags.length === 0
    return hasTag(asset, filter.slice('tag:'.length))
  })
}
