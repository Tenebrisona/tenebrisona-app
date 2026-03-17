import type { PlaylistMode } from '../shared/types/investigation.types'

/** Where a playlist is. The index is kept in case the item is removed while it plays. */
export interface PlaylistPosition {
  itemId: number
  index: number
}

/** Index of the track that comes next, or null at the end. `itemIds` may have changed since it started. */
export function nextIndex(itemIds: number[], current: PlaylistPosition, mode: PlaylistMode): number | null {
  if (itemIds.length === 0) return null
  const found = itemIds.indexOf(current.itemId)
  // Without the current item, the one that took its place is next
  const next = found === -1 ? current.index : found + 1
  if (next < itemIds.length) return next
  return mode === 'loop' ? 0 : null
}
