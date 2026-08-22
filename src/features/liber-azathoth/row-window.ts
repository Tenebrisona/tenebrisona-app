/** Which rows of a long list are in the page, and the room that the others leave. */

/** Mounted above and below what is in view, so that scrolling and Tab find the next row. */
const OVERSCAN_PX = 600
/** Around a row that must stay, so that Tab and Shift+Tab go on from it. */
export const NEIGHBOURS = 2

export interface RowSlot {
  index: number
  /** Height of the rows left out just before this one. */
  gap: number
}

/**
 * The first and the last rows are always there, so that Tab comes into the list at its ends.
 * `kept` are the rows that may not leave the page, as the one with the focus.
 */
export function planRows(
  heights: readonly number[],
  view: { top: number; height: number },
  kept: readonly number[]
): RowSlot[] {
  const from = view.top - OVERSCAN_PX
  const to = view.top + view.height + OVERSCAN_PX
  const wanted = new Set([0, heights.length - 1])
  for (const index of kept) {
    if (index < 0) continue
    for (let near = index - NEIGHBOURS; near <= index + NEIGHBOURS; near++) wanted.add(near)
  }

  const slots: RowSlot[] = []
  let offset = 0
  let gap = 0
  heights.forEach((height, index) => {
    if (wanted.has(index) || (offset + height > from && offset < to)) {
      slots.push({ index, gap })
      gap = 0
    } else {
      gap += height
    }
    offset += height
  })
  return slots
}

/**
 * The row that a key goes to from `from`, or null if the key does not move between rows.
 * A page ends with both rows inside one view, and is never less than one row.
 */
export function rowForKey(key: string, from: number, heights: readonly number[], viewHeight: number): number | null {
  const last = heights.length - 1
  const page = (step: 1 | -1) => {
    let to = from
    let room = viewHeight - heights[from]
    while (heights[to + step] <= room) {
      to += step
      room -= heights[to]
    }
    return to === from ? from + step : to
  }
  const targets: Record<string, () => number> = {
    ArrowDown: () => from + 1,
    ArrowUp: () => from - 1,
    PageDown: () => page(1),
    PageUp: () => page(-1),
    Home: () => 0,
    End: () => last
  }
  if (from < 0 || from > last || !Object.hasOwn(targets, key)) return null
  return Math.min(Math.max(targets[key](), 0), last)
}
