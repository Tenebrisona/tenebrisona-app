/**
 * The rail of the console: an arc of an astrolabe that holds the seals. In the opening it is a whole
 * ring around the eclipse, which opens at the top and comes down as it unrolls. Both are the same
 * curve, a piece of a circle, with another length and another turn.
 * In pixels, y down, from the middle of the row; 0 is the height of the first and the last seals.
 */

/** How much the rail hangs below the first and the last seals, in distances between two seals. The CSS has the same number. */
export const RAIL_SAG = 0.12
/** The ring around the eclipse, in radii of it. */
export const RING_RADIUS = 1.13
/** Marks between two seals. */
const DEGREES = 20
/** The distance between two seals for which the marks and the beads are drawn. In a larger console, they grow with it. */
export const DRAWN_PITCH = 200
/** Where the beads are, in distances between two seals from the middle. */
export const BEADS = [-1.94, -1, 0, 1, 1.94]

const TURN = Math.PI * 2

export interface RailSize {
  /** Between the centers of two seals. */
  pitch: number
  /** From end to end, where it has already faded. */
  width: number
}

export interface Ring {
  /** Center of the eclipse, above the row. */
  y: number
  radius: number
}

export interface Curve {
  length: number
  /** The angle it covers, from the first to the last end. A whole turn is a ring. */
  turn: number
  /** The lowest point, always in the middle. */
  bottom: number
  /** How much all of it is turned around its own center. */
  spin: number
}

export interface RailPoint {
  x: number
  y: number
  /** Angle of the tangent. */
  angle: number
}

const mix = (a: number, b: number, share: number) => a + (b - a) * share

/** The rail in its place. */
export function restCurve({ pitch, width }: RailSize): Curve {
  const sag = pitch * RAIL_SAG
  const reach = pitch * 1.5
  const radius = (reach * reach + sag * sag) / (2 * sag)
  const turn = 2 * Math.asin(Math.min(1, width / 2 / radius))
  return { length: radius * turn, turn, bottom: sag, spin: 0 }
}

/** `unroll` goes from 0, the ring, to 1, the rail in its place. */
export function curveAt(size: RailSize, ring: Ring, unroll: number, spin = 0): Curve {
  const rest = restCurve(size)
  return {
    length: mix(TURN * ring.radius, rest.length, unroll),
    turn: mix(TURN, rest.turn, unroll),
    bottom: mix(ring.y + ring.radius, rest.bottom, unroll),
    spin
  }
}

/** `at` goes from -1 to 1 along the curve, and `depth` is how far from it, towards the inside of the hollow when negative. */
export function pointAt({ length, turn, bottom, spin }: Curve, at: number, depth = 0): RailPoint {
  const radius = length / turn
  const angle = (at * turn) / 2 + spin
  return { x: Math.sin(angle) * (radius + depth), y: bottom - radius + Math.cos(angle) * (radius + depth), angle: -angle }
}

const number = (value: number) => value.toFixed(2)
const place = ({ x, y }: RailPoint) => `${number(x)} ${number(y)}`

/** The line, drawn from the middle to both ends: `share` is how much of it is already there. */
export function linePath(curve: Curve, share = 1, depth = 0): string {
  if (share <= 0) return ''
  // Two arcs from the middle, since a whole ring would start and end in the same point
  const radius = number(curve.length / curve.turn + depth)
  const middle = place(pointAt(curve, 0, depth))
  const half = (end: number) => `M${middle}A${radius} ${radius} 0 0 ${end > 0 ? 0 : 1} ${place(pointAt(curve, end, depth))}`
  return half(-share) + half(share)
}

/** The marks of degree below the line, which come out as the line passes. The longer ones have a path of their own. */
export function degreePaths(curve: Curve, { pitch, width }: RailSize, share = 1): { fine: string; long: string } {
  const paths = { fine: '', long: '' }
  const unit = pitch / DRAWN_PITCH
  const count = Math.floor((width / 2 / pitch) * DEGREES)
  for (let i = -count; i <= count; i++) {
    const at = i / count
    const grown = Math.min(1, (share * 1.12 - Math.abs(at)) / 0.12)
    if (grown <= 0) continue
    const isHalf = i % (DEGREES / 2) === 0
    const isFifth = i % (DEGREES / 4) === 0
    const depth = unit * (3 + (isHalf ? 11 : isFifth ? 8.5 : 5.5) * grown)
    paths[isFifth ? 'long' : 'fine'] += `M${place(pointAt(curve, at, 2.5))}L${place(pointAt(curve, at, depth))}`
  }
  return paths
}

/** Where along the curve something at `x` distances between seals is, once the rail is in its place. */
export function alongRest(size: RailSize, x: number): number {
  const { length, turn } = restCurve(size)
  return (Math.asin((x * size.pitch * turn) / length) * 2) / turn
}

/** How far each bead slides towards the seal that is pointed: the two beside it come close, and the others lean. */
export function beadPlaces(pointed: number | null): number[] {
  if (pointed === null) return BEADS
  const seal = pointed - 1.5
  return BEADS.map((bead) => {
    const away = seal - bead
    const isBeside = Math.abs(away) < 0.75
    return bead + Math.sign(away) * (isBeside ? 0.09 : 0.05)
  })
}
