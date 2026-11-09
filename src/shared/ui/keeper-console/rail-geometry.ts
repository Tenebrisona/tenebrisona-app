/**
 * The rail of the console: an arc of an astrolabe that holds the seals, a piece of a large circle.
 * In pixels, y down, from the middle of the row; 0 is the height of the first and the last seals.
 */

/** How much the rail hangs below the first and the last seals, in distances between two seals. The CSS has the same number. */
export const RAIL_SAG = 0.12
/** Marks between two seals. */
const DEGREES = 20
/** The distance between two seals for which the marks and the beads are drawn. In a larger console, they grow with it. */
export const DRAWN_PITCH = 200
/** Where the beads are, in distances between two seals from the middle. */
export const BEADS = [-1.94, -1, 0, 1, 1.94]

export interface RailSize {
  /** Between the centers of two seals. */
  pitch: number
  /** From end to end, where it has already faded. */
  width: number
}

export interface Curve {
  radius: number
  /** The angle it covers, from the first to the last end. */
  turn: number
  /** The lowest point, always in the middle. */
  bottom: number
}

export interface RailPoint {
  x: number
  y: number
  /** Angle of the tangent. */
  angle: number
}

export function railCurve({ pitch, width }: RailSize): Curve {
  const sag = pitch * RAIL_SAG
  const reach = pitch * 1.5
  const radius = (reach * reach + sag * sag) / (2 * sag)
  return { radius, turn: 2 * Math.asin(Math.min(1, width / 2 / radius)), bottom: sag }
}

/** `at` goes from -1 to 1 along the curve, and `depth` is how far below it. */
export function pointAt({ radius, turn, bottom }: Curve, at: number, depth = 0): RailPoint {
  const angle = (at * turn) / 2
  return { x: Math.sin(angle) * (radius + depth), y: bottom - radius + Math.cos(angle) * (radius + depth), angle: -angle }
}

const number = (value: number) => value.toFixed(2)
const place = ({ x, y }: RailPoint) => `${number(x)} ${number(y)}`

export function linePath(curve: Curve): string {
  const radius = number(curve.radius)
  return `M${place(pointAt(curve, -1))}A${radius} ${radius} 0 0 0 ${place(pointAt(curve, 1))}`
}

/** The marks of degree below the line. The longer ones have a path of their own. */
export function degreePaths(curve: Curve, { pitch, width }: RailSize): { fine: string; long: string } {
  const paths = { fine: '', long: '' }
  const unit = pitch / DRAWN_PITCH
  const count = Math.floor((width / 2 / pitch) * DEGREES)
  for (let i = -count; i <= count; i++) {
    const at = alongRail(curve, (i / DEGREES) * pitch)
    const isHalf = i % (DEGREES / 2) === 0
    const isFifth = i % (DEGREES / 4) === 0
    const depth = unit * (isHalf ? 14 : isFifth ? 11.5 : 8.5)
    paths[isFifth ? 'long' : 'fine'] += `M${place(pointAt(curve, at, 2.5))}L${place(pointAt(curve, at, depth))}`
  }
  return paths
}

/** Where along the curve the point at `x` is. */
export function alongRail({ radius, turn }: Curve, x: number): number {
  return (Math.asin(x / radius) * 2) / turn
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
