/**
 * The constellation that joins the seals of the menu, as a pure function of time. Distances are in
 * hundredths of the space between two seals, from the middle of the row and the center of the lower seals.
 */

export interface Point {
  x: number
  y: number
}

export const SEALS: Point[] = [{ x: -150, y: -14 }, { x: -50, y: 0 }, { x: 50, y: -14 }, { x: 150, y: 0 }]

/** `size` is how large the star is, and `step` the seal with which it comes in the opening. */
export const STARS: (Point & { size: number; step: number })[] = [
  { x: -238, y: -30, size: 0.7, step: 0 },
  { x: -193, y: 3, size: 0.9, step: 0 },
  { x: -101, y: -30, size: 1.1, step: 1 },
  { x: 1, y: 15, size: 1.05, step: 2 },
  { x: 99, y: -32, size: 1, step: 3 },
  { x: 192, y: -24, size: 0.9, step: 3 },
  { x: 236, y: 5, size: 0.65, step: 3 }
]

/** An end of a line: a star or a seal, by its number. */
type End = { star: number } | { seal: number }

export interface Line {
  from: End
  to: End
  step: number
  /** At the ends of the sky, and fainter. */
  isFar?: boolean
}

export const LINES: Line[] = [
  { from: { star: 0 }, to: { star: 1 }, step: 0, isFar: true },
  { from: { star: 1 }, to: { seal: 0 }, step: 0 },
  { from: { seal: 0 }, to: { star: 2 }, step: 1 },
  { from: { star: 2 }, to: { seal: 1 }, step: 1 },
  { from: { seal: 1 }, to: { star: 3 }, step: 2 },
  { from: { star: 3 }, to: { seal: 2 }, step: 2 },
  { from: { seal: 2 }, to: { star: 4 }, step: 3 },
  { from: { star: 4 }, to: { seal: 3 }, step: 3 },
  { from: { seal: 3 }, to: { star: 5 }, step: 3 },
  { from: { star: 5 }, to: { star: 6 }, step: 3, isFar: true }
]

/** The stars on both sides of a seal. */
export const starsOf = (seal: number): [number, number] => [seal + 1, seal + 2]
export const lineTo = (star: number, seal: number): Line => ({ from: { star }, to: { seal }, step: 0 })

/** Lines end this far from the center of a star of size 1: beyond its rays, also when it is lit. */
export const STAR_GAP = 9
const DRIFT = { x: 2, y: 3.6 }
/** The light crosses the sky in this time, and rests before the next one. */
const CROSSING_SECONDS = 7
const REST_SECONDS = 3

export interface Sky {
  stars: Point[]
  /** How much each star is lit by the light that passes, from 0 to 1. */
  flares: number[]
  spark: Point & { angle: number; power: number }
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const placeOf = (stars: Point[], end: End): Point => ('star' in end ? stars[end.star] : SEALS[end.seal])

export function skyAt(time: number): Sky {
  const stars = STARS.map(({ x, y }, i) => ({
    x: x + DRIFT.x * Math.sin(time * 0.43 + i * 2.1),
    y: y + DRIFT.y * Math.sin(time * 0.61 + i * 1.37)
  }))
  const ends = LINES.map(({ from, to }) => {
    const [a, b] = [placeOf(stars, from), placeOf(stars, to)]
    return { a, b, length: Math.hypot(b.x - a.x, b.y - a.y) }
  })
  const whole = ends.reduce((sum, { length }) => sum + length, 0)
  // It starts after a rest, so that nothing runs over a menu that has just come. In the next rest the
  // distance goes on growing, for the last stars to go out
  const started = time - REST_SECONDS
  const travelled = started < 0 ? -Infinity : ((started % (CROSSING_SECONDS + REST_SECONDS)) / CROSSING_SECONDS) * whole
  let left = Math.min(whole, Math.max(0, travelled))
  let i = 0
  while (i < ends.length - 1 && left > ends[i].length) left -= ends[i++].length
  const { a, b, length } = ends[i]
  const f = left / length
  const x = a.x + (b.x - a.x) * f
  const y = a.y + (b.y - a.y) * f

  // It goes into each star and comes out on the other side
  const away = stars.map((star, at) => Math.hypot(star.x - x, star.y - y) - STAR_GAP * STARS[at].size * 0.6)
  const power = travelled > 0 && travelled < whole ? clamp01(Math.min(...away) / 9) : 0

  let passed = 0
  const flares = STARS.map(() => 0)
  LINES.forEach(({ from, to }, line) => {
    if ('star' in from) flares[from.star] = flareOf(travelled - passed)
    passed += ends[line].length
    if ('star' in to) flares[to.star] = flareOf(travelled - passed)
  })
  return { stars, flares, spark: { x, y, angle: Math.atan2(b.y - a.y, b.x - a.x), power } }
}

/** By how far the light is beyond the star: it lights up as the light comes in, and takes longer to go out. */
const flareOf = (beyond: number) => (beyond < 0 ? clamp01(1 + beyond / 9) : Math.exp(-beyond / 22))

/** A line that leaves its stars alone. At a seal it needs no gap: it passes behind it. */
export function linePath({ stars }: Pick<Sky, 'stars'>, { from, to }: Line): string {
  const [a, b] = [placeOf(stars, from), placeOf(stars, to)]
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const [dx, dy] = [(b.x - a.x) / length, (b.y - a.y) / length]
  const gap = (end: End) => ('star' in end ? STAR_GAP * STARS[end.star].size : 0)
  const at = (point: Point, away: number) => `${(point.x + dx * away).toFixed(2)} ${(point.y + dy * away).toFixed(2)}`
  return `M${at(a, gap(from))}L${at(b, -gap(to))}`
}
