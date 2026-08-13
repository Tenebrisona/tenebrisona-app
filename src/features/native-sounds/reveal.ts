/** Brings an open row into view by moving its list alone: scrollIntoView would also move the panel around it. */
export function revealRow(inside: HTMLElement | null): void {
  const row = inside?.closest('li')
  const list = inside?.closest('.native-list')
  if (!row || !list) return
  // In a very narrow window the list does not scroll, and the panel does
  if (list.scrollHeight <= list.clientHeight) return row.scrollIntoView({ block: 'nearest' })
  const place = row.getBoundingClientRect()
  const view = list.getBoundingClientRect()
  const above = place.top - view.top
  const below = place.bottom - view.bottom
  // One that does not fit starts at the top, with its name in sight
  if (above < 0 || place.height > view.height) list.scrollTop += above
  else if (below > 0) list.scrollTop += below
}
