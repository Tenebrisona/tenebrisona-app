import { COVER_QUERY_MAX_LENGTH } from '../../shared/types/ipc'
import type { CoverCandidate } from '../../shared/types/ipc'

/** Added to the search for the mood of the game. In English, as most of what is out there. */
export const COVER_MOOD_WORDS = 'vintage 1920s dark'
export const COVER_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_COVER_BYTES = 10 * 1024 * 1024

/** What goes to the internet. The mood words always fit: the typed text gives them room. */
export function coverSearchText(query: string, hasMood: boolean): string {
  const text = query.trim()
  if (!hasMood || !text) return text
  return `${text.slice(0, COVER_QUERY_MAX_LENGTH - COVER_MOOD_WORDS.length - 1).trim()} ${COVER_MOOD_WORDS}`
}

/** The images so far and the new ones of the next page, each one once. */
export function addCandidates(current: CoverCandidate[], found: CoverCandidate[]): CoverCandidate[] {
  const ids = new Set(current.map(({ id }) => id))
  return [...current, ...found.filter(({ id }) => !ids.has(id) && ids.add(id))]
}

/** Why a dropped or pasted file cannot be a cover, or null when it can. */
export function imageProblem({ type, size }: { type: string; size: number }): 'type' | 'size' | null {
  if (!COVER_IMAGE_TYPES.includes(type)) return 'type'
  return size > MAX_COVER_BYTES ? 'size' : null
}
