/** Which rows of a long list are in the page, and the room that the others leave. */

/** Mounted above and below what is in view, so that scrolling and Tab find the next row. */
const OVERSCAN_PX = 600
/** Around a row that must stay, so that Tab and Shift+Tab go on from it. */
const NEIGHBOURS = 2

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
