import type { Investigation } from '../../shared/types/investigation.types'

/** The one that "Continuar" opens: the last one opened, or else the newest. An archived one never counts. */
export function pickInvestigation<T extends Pick<Investigation, 'id' | 'archived' | 'created_at'>>(
  list: readonly T[], lastId: number | null
): T | null {
  const active = list.filter(({ archived }) => archived !== 1)
  const newest = (a: T, b: T) => (b.created_at.localeCompare(a.created_at) || b.id - a.id)
  return active.find(({ id }) => id === lastId) ?? active.sort(newest)[0] ?? null
}
