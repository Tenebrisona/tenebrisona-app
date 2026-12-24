/** The jewel in the "o" of the title, in units of its drawing: center 0,0, and the hole of the letter about 20 on each side. */
const CORNER = 16.6
/** How far the edge of each eyelid is from the middle when it is wide open. */
const UPPER = 13.5
const LOWER = 10.5
/** Even closed, the lids leave a line of light. */
const CLOSED = 0.4

const n = (value: number) => value.toFixed(2)

export interface EyelidPaths {
  /** The opening between the eyelids. */
  opening: string
  /** Edge of each one, for the light that runs along it. */
  upper: string
  lower: string
  /** Fold behind each edge, which the skin makes as it opens. */
  crease: string
}

/** The eyelids at an opening from 0 to 1. They are curves that move, and not a drawing squashed: they keep their thickness. */
export function eyelids(open: number): EyelidPaths {
  // The control point of a quadratic curve is twice as far as its middle
  const top = -2 * (CLOSED + (UPPER - CLOSED) * open)
  const bottom = 2 * (CLOSED + (LOWER - CLOSED) * open)
  // Fuller on the outer side, as an eye is
  const upper = (shift: number) => `M${-CORNER} ${n(shift)}C-9 ${n(top * 0.72 + shift)} 6 ${n(top * 0.68 + shift)} ${CORNER} ${n(shift)}`
  const lower = (shift: number) => `C8 ${n(bottom * 0.7 + shift)} -8 ${n(bottom * 0.66 + shift)} ${-CORNER} ${n(shift)}`
  return {
    opening: `${upper(0)}${lower(0)}Z`,
    upper: upper(0),
    lower: `M${CORNER} 0${lower(0)}`,
    crease: `M-15 ${n(-1.6 - open)}C-9 ${n(top * 0.72 - 3.2)} 6 ${n(top * 0.68 - 3.2)} 15 ${n(-1.6 - open)}`
  }
}

/** A slit with sharp points above and below. */
export function slitPath(width: number, height: number): string {
  const [w, h] = [width, height]
  return `M0 ${n(-h)}C${n(w * 0.35)} ${n(-h * 0.55)} ${n(w)} ${n(-h * 0.35)} ${n(w)} 0S${n(w * 0.35)} ${n(h * 0.55)} 0 ${n(h)}` +
    `C${n(-w * 0.35)} ${n(h * 0.55)} ${n(-w)} ${n(h * 0.35)} ${n(-w)} 0S${n(-w * 0.35)} ${n(-h * 0.55)} 0 ${n(-h)}Z`
}

/** Fibres of the iris: strokes that leave the pupil at uneven lengths, always the same ones. */
export function fibresPath(count: number, from: number, to: number, seed: number): string {
  let path = ''
  for (let i = 0; i < count; i++) {
    // The golden angle in place of chance: uneven, and the same in every drawing
    const chance = (salt: number) => ((i + seed) * 0.618034 * salt) % 1
    const angle = ((i + 0.7 * chance(1)) / count) * Math.PI * 2
    const bend = angle + (chance(3) - 0.5) * 0.16
    const [start, end] = [from + 1.6 * chance(5), to - (to - from) * 0.45 * chance(7)]
    const middle = (start + end) / 2
    path += `M${n(Math.cos(angle) * start)} ${n(Math.sin(angle) * start)}` +
      `Q${n(Math.cos(bend) * middle)} ${n(Math.sin(bend) * middle)} ${n(Math.cos(angle) * end)} ${n(Math.sin(angle) * end)}`
  }
  return path
}
