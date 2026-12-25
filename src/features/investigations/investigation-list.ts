import { getLocale, t } from '../../shared/i18n'
import type { Investigation } from '../../shared/types/investigation.types'

export const typeLabel = (type: Investigation['type']): string => t(`investigations.type_${type}`)

export type SortOrder = 'newest' | 'oldest' | 'opened' | 'title'

export interface ListFilters {
  query: string
  type: Investigation['type'] | 'all'
  archived: boolean
  sort: SortOrder
}

/** Lets "mascaras" find "Máscaras". */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

// The timestamp format sorts as text. The id settles investigations created in the same second.
function byAge(a: Investigation, b: Investigation): number {
  return a.created_at.localeCompare(b.created_at) || a.id - b.id
}

const COMPARE: Record<SortOrder, (a: Investigation, b: Investigation) => number> = {
  newest: (a, b) => byAge(b, a),
  oldest: byAge,
  // The ones never opened come last
  opened: (a, b) => (b.last_opened_at ?? '').localeCompare(a.last_opened_at ?? '') || byAge(b, a),
  title: (a, b) => a.title.localeCompare(b.title, getLocale(), { numeric: true, sensitivity: 'base' }) || byAge(a, b)
}

export function filterInvestigations<T extends Investigation>(list: T[], filters: ListFilters): T[] {
  const query = normalize(filters.query)
  return list
    .filter(
      (item) =>
        (item.archived === 1) === filters.archived &&
        (filters.type === 'all' || item.type === filters.type) &&
        normalize(item.title).includes(query)
    )
    .sort(COMPARE[filters.sort])
}
