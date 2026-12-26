/** With reduced motion, the light goes from one mark to the next, as the hours of a clock. */
const MARKS = 12

/**
 * The angle, in turns from the top and clockwise, of the point that is this share of the way around a rectangle.
 * A cone turns at a constant angle: on a wide button, its light would crawl over the top and jump along the sides.
 */
export function turnAt(share: number, width: number, height: number): number {
  if (share <= 0) return 0
  if (share >= 1) return 1
  const [halfWidth, halfHeight] = [width / 2, height / 2]
  // The second half is the first one, seen from the other side
  if (share >= 0.5) return 0.5 + turnAt(share - 0.5, width, height)
  const way = share * 2 * (width + height)
  let x = halfWidth
  let y = halfHeight
  if (way < halfWidth) x = way
  else if (way < halfWidth + height) y = halfHeight - (way - halfWidth)
  else [x, y] = [halfWidth - (way - halfWidth - height), -halfHeight]
  return Math.atan2(x, y) / (2 * Math.PI)
}

export const markOf = (share: number) => Math.floor(share * MARKS) / MARKS
