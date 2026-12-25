/**
 * The arm that holds the seals of the menu: it comes in from the left, passes in front of the first
 * and the third seals and behind the others, and ends in a loose curl. Here is only its shape and its
 * movement, in pixels and seconds. tentacle-renderer.ts gives it a skin.
 */

/** A seal in the row: its center and its radius. */
export interface SealPlace {
  x: number
  y: number
  r: number
}

/** The seals that hide the arm. It passes in front of the other two, below their icons. */
export const HIDING_SEALS = [1, 3]

/** Points of the arm: enough for the curl to be round. */
export const SPINE_POINTS = 260

/** One point after another, from the edge of the window to the tip. */
export interface Spine {
  x: Float32Array
  y: Float32Array
  /** Direction of the arm, as a unit vector. */
  dx: Float32Array
  dy: Float32Array
  /** Half of its width. */
  w: Float32Array
  /** Distance from the tip along the skin, which does not change as the arm sways, breathes or comes in. */
  s: Float32Array
  /** The same distance in suckers: they get smaller and closer towards the tip. */
  beat: Float32Array
}

/** [seal, x, y, freedom], x and y in radii from the center of the seal. Freedom is how far the point may sway: held by a seal, little. */
const PATH: [number, number, number, number][] = [
  [0, -4.4, 0.1, 0.5],
  [0, -2.75, -0.42, 1.1],
  [0, -1.6, -0.02, 0.6],
  [0, -0.86, 0.72, 0.15],
  [0, 0, 1.02, 0.08],
  [0, 0.86, 0.76, 0.15],
  [0, 1.5, 0.2, 0.7],
  [1, -0.95, -0.72, 0.2],
  [1, 0, -1.09, 0.08],
  [1, 0.78, -0.8, 0.15],
  [1, 1.5, -0.02, 0.8],
  [2, -0.88, 0.72, 0.15],
  [2, 0, 1, 0.08],
  [2, 0.86, 0.72, 0.15],
  [2, 1.5, 0.18, 0.8],
  [3, -0.95, -0.75, 0.25],
  [3, 0, -1.12, 0.1],
  [3, 0.78, -0.83, 0.12],
  [3, 1.14, -0.1, 0.15],
  [3, 1.12, 0.48, 0.3],
  [3, 1.27, 1.02, 0.45],
  [3, 1.64, 1.26, 0.55],
  [3, 1.99, 0.93, 0.6],
  [3, 1.73, 0.57, 0.6],
  [3, 1.44, 0.76, 0.6],
  [3, 1.6, 0.95, 0.6]
]
/** The last points are loose: they curl. */
const TIP_FROM = PATH.length - 6
/** Where the curl starts, and how far it goes, in radii from the last seal. */
const CURL_FROM = 1.12
const CURL_WIDTH = 1.05
const SWAY = 0.085
/** Points between one knot of the path and the next. */
const STEPS = 16
const DENSE_POINTS = (PATH.length - 1) * STEPS + 1
/** Half of the width where the arm is thickest, and at the tip, in radii of a seal. */
const THICK = 0.36
const THIN = 0.03
/** A sucker for each this many half widths. */
const SUCKER_SPACING = 1.02

/** Half width at rest, in radii of a seal, by the share of the arm between there and the tip. */
const thickness = (rest: number) => THIN + (THICK - THIN) * rest ** 0.74
const approach = (from: number, to: number, dt: number, seconds: number) => to + (from - to) * Math.exp(-dt / seconds)
const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

export interface TentacleInput {
  dt: number
  /** 0 to 1: how much of it has come in. */
  reach: number
  /** 0 to 1: how loud the music is. */
  pulse: number
  /** Eased pointer, from -1 to 1. */
  pointer: { x: number; y: number }
}

export class Tentacle {
  readonly spine: Spine = {
    x: new Float32Array(SPINE_POINTS),
    y: new Float32Array(SPINE_POINTS),
    dx: new Float32Array(SPINE_POINTS),
    dy: new Float32Array(SPINE_POINTS),
    w: new Float32Array(SPINE_POINTS),
    s: new Float32Array(SPINE_POINTS),
    beat: new Float32Array(SPINE_POINTS)
  }
  /** How much each seal is pointed, from 0 to 1. */
  readonly grip = [0, 0, 0, 0]
  /** The light of the pointed seal: where it is, which goes from one seal to the next, and how strong. */
  readonly lamp = { x: 0, y: 0, power: 0 }
  /** Distance from the tip of the light that runs to the pointed seal, and its strength. */
  readonly spark = { s: 0, power: 0 }
  /** Radius of a seal, the unit of everything here. */
  unit = 0
  seals: SealPlace[] = []
  /** Length of the skin: the one of the arm when it was placed. */
  private skin = 0
  /** 0 to 1: how much of its width the curl has, in a narrow window. */
  private room = 1
  private pointed: number | null = null
  /** Clock of the sway, which runs faster with a seal pointed. */
  private phase = 0
  /** Fine points of the whole arm, before what has not come in is left out. */
  private readonly dense = { x: new Float32Array(DENSE_POINTS), y: new Float32Array(DENSE_POINTS), s: new Float32Array(DENSE_POINTS) }

  /** The arm comes in at x = 0 and its curl has to fit in the `width` of the window. */
  place(seals: SealPlace[], width: number): void {
    if (JSON.stringify(seals) !== JSON.stringify(this.seals)) this.skin = 0
    this.seals = seals
    this.unit = seals[0].r
    const last = seals[seals.length - 1]
    this.room = Math.min(1, Math.max(0.3, ((width - last.x) / last.r - CURL_FROM - 0.15) / CURL_WIDTH))
  }

  point(index: number | null): void {
    if (index === this.pointed) return
    this.pointed = index
    if (index === null) return
    // The light starts a little before the seal, and not at the edge: it answers at once
    this.spark.power = 1
    this.spark.s = this.distanceTo(index) + this.unit * 5
    if (this.lamp.power < 0.05) this.moveLamp(1)
  }

  /** Straight to where it would end, for reduced motion. */
  settle(): void {
    this.grip.forEach((_, i) => (this.grip[i] = i === this.pointed ? 1 : 0))
    this.lamp.power = this.pointed === null ? 0 : 1
    this.moveLamp(1)
    this.spark.power = 0
  }

  step({ dt, reach, pulse, pointer }: TentacleInput): void {
    const { grip, lamp, spark, pointed, unit } = this
    if (this.seals.length < 4) return
    grip.forEach((value, i) => (grip[i] = approach(value, i === pointed ? 1 : 0, dt, i === pointed ? 0.16 : 0.3)))
    lamp.power = approach(lamp.power, pointed === null ? 0 : 1, dt, pointed === null ? 0.35 : 0.16)
    this.moveLamp(1 - Math.exp(-dt / 0.14))
    this.phase += dt * (1 + 0.7 * lamp.power)
    spark.s -= dt * unit * 13
    spark.power = approach(spark.power, 0, dt, 0.45)
    this.bend(pointer)
    this.cut(reach, pulse)
  }

  private moveLamp(share: number): void {
    const seal = this.pointed === null ? undefined : this.seals[this.pointed]
    if (!seal) return
    this.lamp.x += (seal.x - this.lamp.x) * share
    this.lamp.y += (seal.y - this.lamp.y) * share
  }

  private distanceTo(index: number): number {
    const { spine } = this
    const { x } = this.seals[index] ?? { x: 0 }
    let i = 0
    while (i < SPINE_POINTS - 1 && spine.x[i] < x) i++
    return spine.s[i]
  }

  /** Where each point of the path is now, and a smooth curve through all of them. */
  private bend(pointer: { x: number; y: number }): void {
    const { seals, grip, phase, unit, dense } = this
    const knots = PATH.map(([seal, x, y, freedom], i) => {
      const { x: cx, y: cy } = seals[seal]
      // Two slow waves that run to the tip, never in step
      const along = Math.sin(phase * 0.83 - i * 0.72) + 0.5 * Math.sin(phase * 1.37 - i * 1.21 + 2)
      const across = Math.cos(phase * 0.71 - i * 0.85 + 1) + 0.5 * Math.sin(phase * 1.13 - i * 0.5)
      // What touches the pointed seal tightens around it
      const tight = 1 - 0.05 * grip[seal] * (1 - Math.min(1, freedom))
      const tip = Math.max(0, i - TIP_FROM + 1) / 6
      const curl = tip * (0.12 * Math.sin(phase * 0.6) - 0.08 * grip[3])
      const right = x * tight + SWAY * freedom * along + curl + tip * 0.1 * pointer.x
      return [
        cx + unit * (tip > 0 && right > CURL_FROM ? CURL_FROM + (right - CURL_FROM) * this.room : right),
        cy + unit * (y * tight + SWAY * freedom * across - curl * 0.6 + tip * 0.08 * pointer.y)
      ]
    })
    knots[0][0] = Math.min(-unit * 0.6, knots[1][0] - unit)

    // Catmull-Rom: the curve goes through every knot
    const last = knots.length - 1
    let s = 0
    for (let k = 0; k <= last * STEPS; k++) {
      const i = Math.min(last - 1, Math.floor(k / STEPS))
      const f = k / STEPS - i
      const [a, b, c, d] = [knots[Math.max(0, i - 1)], knots[i], knots[i + 1], knots[Math.min(last, i + 2)]]
      for (const [axis, line] of [dense.x, dense.y].entries()) {
        const bend = 2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]
        const twist = 3 * (b[axis] - c[axis]) + d[axis] - a[axis]
        line[k] = b[axis] + 0.5 * f * (c[axis] - a[axis] + f * (bend + f * twist))
      }
      if (k > 0) s += Math.hypot(dense.x[k] - dense.x[k - 1], dense.y[k] - dense.y[k - 1])
      dense.s[k] = s
    }
  }

  /** The part that has come in, in even steps, with its width. */
  private cut(reach: number, pulse: number): void {
    const { spine, dense, unit, phase, seals, grip } = this
    const whole = dense.s[DENSE_POINTS - 1]
    const length = whole * clamp01(reach)
    this.skin ||= whole
    let k = 0
    for (let i = 0; i < SPINE_POINTS; i++) {
      const s = (i / (SPINE_POINTS - 1)) * length
      while (k < DENSE_POINTS - 2 && dense.s[k + 1] < s) k++
      const f = clamp01((s - dense.s[k]) / Math.max(1e-6, dense.s[k + 1] - dense.s[k]))
      spine.x[i] = dense.x[k] + (dense.x[k + 1] - dense.x[k]) * f
      spine.y[i] = dense.y[k] + (dense.y[k + 1] - dense.y[k]) * f
      // Coming in, it is the thin end that leads, and the rest of the body slides after it
      const rest = (length - s) / whole
      spine.s[i] = rest * this.skin
      const held = Math.max(...seals.map((seal, at) => grip[at] * Math.exp(-(((spine.x[i] - seal.x) / (seal.r * 1.5)) ** 2))))
      const breath = 1 + 0.045 * Math.sin(phase * 1.6 - s / (unit * 1.1)) + 0.05 * pulse + 0.07 * held
      spine.w[i] = unit * thickness(rest) * breath * Math.min(1, reach * 8)
    }
    let beat = 0
    for (let i = SPINE_POINTS - 1; i >= 0; i--) {
      const [before, after] = [Math.max(0, i - 1), Math.min(SPINE_POINTS - 1, i + 1)]
      const dx = spine.x[after] - spine.x[before]
      const dy = spine.y[after] - spine.y[before]
      const size = Math.hypot(dx, dy) || 1
      spine.dx[i] = dx / size
      spine.dy[i] = dy / size
      const step = spine.s[i] - spine.s[after]
      beat += step / (unit * thickness((spine.s[i] - step / 2) / this.skin) * SUCKER_SPACING)
      spine.beat[i] = beat
    }
  }
}
