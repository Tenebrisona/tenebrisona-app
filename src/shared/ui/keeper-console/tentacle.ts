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
  [0, 0, 1.05, 0.08],
  [0, 0.86, 0.76, 0.15],
  [0, 1.5, 0.2, 0.7],
  [1, -0.95, -0.72, 0.2],
  [1, 0, -1.09, 0.08],
  [1, 0.78, -0.8, 0.15],
  [1, 1.5, -0.02, 0.8],
  [2, -0.88, 0.72, 0.15],
  [2, 0, 1.01, 0.08],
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
/** The point of the path that touches each seal. */
const CONTACTS = [4, 8, 12, 16]
/** The way in: [seconds, point of the path]. It feels its way, steps back, and rests on each seal it catches. */
const ENTRY: [number, number][] = [
  [0, 0], [1, 2.4], [1.45, 1.9], [2.3, 5.4], [2.75, 5.1], [3.5, 9.4], [3.9, 9.1], [4.6, 13.3], [4.95, 13], [5.65, 17.7], [5.95, 17.5], [7.2, PATH.length - 1]
]
/** Once in, it needs this many seconds. */
export const ENTRY_SECONDS = ENTRY[ENTRY.length - 1][0]
/** Where the curl starts, and how far it goes, in radii from the last seal. */
const CURL_FROM = 1.12
const CURL_WIDTH = 1.05
const SWAY = 0.2
/** Points between one knot of the path and the next. */
const STEPS = 16
const DENSE_POINTS = (PATH.length - 1) * STEPS + 1
/** Half of the width where the arm is thickest, and at the tip, in radii of a seal. */
const THICK = 0.36
const THIN = 0.03
/** A sucker for each this many half widths. */
const SUCKER_SPACING = 1.02

/** Half width at rest, in radii of a seal, by the share of the arm between there and the tip. */
const thickness = (rest: number) => THIN + (THICK - THIN) * rest ** 0.62
const approach = (from: number, to: number, dt: number, seconds: number) => to + (from - to) * Math.exp(-dt / seconds)
const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/** Where the tip is on the path after so many seconds. */
function entryAt(seconds: number): number {
  const next = ENTRY.findIndex(([at]) => at > seconds)
  if (next === -1) return PATH.length - 1
  const [[from, start], [to, end]] = [ENTRY[next - 1], ENTRY[next]]
  const x = (seconds - from) / (to - from)
  return start + (end - start) * x * x * (3 - 2 * x)
}

/** How a seal moves with the arm: from its place, in pixels, and turned, in radians. */
export interface Hold {
  x: number
  y: number
  tilt: number
}

export interface TentacleInput {
  dt: number
  /** Still hidden, or free to come in. */
  isAwake: boolean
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
  /** A swelling that runs from the edge to the tip now and then: distance from the tip, and strength. */
  readonly wave = { s: 0, power: 0 }
  /** Loose until the arm catches it, and then moving with it. */
  readonly holds: Hold[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, tilt: 0 }))
  /** Clock of everything on its skin. */
  phase = 0
  /** Radius of a seal, the unit of everything here. */
  unit = 0
  seals: SealPlace[] = []
  /** Length of the skin: the one of the arm when it was placed. */
  private skin = 0
  /** 0 to 1: how much of its width the curl has, in a narrow window. */
  private room = 1
  private pointed: number | null = null
  /** Seconds since it started to come in. */
  private entered = 0
  /** 0 to 1: how firmly each seal is held. */
  private readonly caught = [0, 0, 0, 0]
  /** A push on each seal, that springs back: how far, in radii, and how fast. */
  private readonly push = [0, 1, 2, 3].map(() => ({ at: 0, speed: 0 }))
  private nextWave = 3
  private isStill = false
  /** Fine points of the whole arm, before what has not come in is left out. */
  private readonly dense = { x: new Float32Array(DENSE_POINTS), y: new Float32Array(DENSE_POINTS), s: new Float32Array(DENSE_POINTS) }

  /** The arm comes in at x = 0 and its curl has to fit in the `width` of the window. */
  place(seals: SealPlace[], width: number): void {
    if (JSON.stringify(seals) !== JSON.stringify(this.seals)) this.skin = 0
    this.seals = seals
    this.unit = seals[0].r
    const last = seals[seals.length - 1]
    this.room = Math.min(1, Math.max(0.3, ((width - last.x) / last.r - CURL_FROM - 0.4) / CURL_WIDTH))
  }

  point(index: number | null): void {
    if (index === this.pointed) return
    this.pointed = index
    if (index === null) return
    if (this.caught[index] > 0) this.shove(index, 0.9)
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
    this.spark.power = this.wave.power = 0
    this.entered = ENTRY_SECONDS
    this.isStill = true
    this.caught.fill(1)
    for (const spring of this.push) spring.at = spring.speed = 0
  }

  /** All of the arm is in. */
  get isIn(): boolean {
    return this.entered >= ENTRY_SECONDS
  }

  step({ dt, isAwake, pulse, pointer }: TentacleInput): void {
    const { grip, lamp, spark, pointed, unit } = this
    if (this.seals.length < 4) return
    if (dt > 0) this.isStill = false
    if (isAwake) this.entered = Math.min(ENTRY_SECONDS, this.entered + dt)
    grip.forEach((value, i) => (grip[i] = approach(value, i === pointed ? 1 : 0, dt, i === pointed ? 0.16 : 0.3)))
    lamp.power = approach(lamp.power, pointed === null ? 0 : 1, dt, pointed === null ? 0.35 : 0.16)
    this.moveLamp(1 - Math.exp(-dt / 0.14))
    this.phase += dt * (1.3 + 0.7 * lamp.power + 0.9 * pulse)
    spark.s -= dt * unit * 13
    spark.power = approach(spark.power, 0, dt, 0.45)
    this.stepWave(dt)
    const tip = entryAt(this.entered)
    this.stepHolds(dt, tip)
    this.bend(pointer)
    this.cut(tip, pulse, pointer)
  }

  private stepWave(dt: number): void {
    const { wave, unit, skin, spine } = this
    if (wave.power === 0) {
      if (this.isIn) this.nextWave -= dt
      if (this.nextWave > 0) return
      // From here on, never at the same pace
      this.nextWave = 3.5 + Math.random() * 4
      wave.s = skin + unit * 2
      wave.power = 1
      return
    }
    const before = wave.s
    wave.s -= dt * unit * 7.5
    this.seals.forEach((seal, i) => {
      let at = 0
      while (at < SPINE_POINTS - 1 && spine.x[at] < seal.x) at++
      if (before > spine.s[at] && wave.s <= spine.s[at]) this.shove(i, 0.7)
    })
    if (wave.s < -unit) wave.power = 0
  }

  /** The arm lifts the seals that lie on it, and presses down those it passes over. */
  private shove(index: number, strength: number): void {
    this.push[index].speed += (HIDING_SEALS.includes(index) ? 1 : -1) * strength
  }

  private stepHolds(dt: number, tip: number): void {
    const { seals, holds, caught, push, grip, phase } = this
    holds.forEach((hold, i) => {
      const isCaught = tip > CONTACTS[i] + 0.3
      if (isCaught && caught[i] === 0) this.shove(i, 1.5)
      caught[i] = isCaught ? Math.max(1e-3, approach(caught[i], 1, dt, 0.35)) : 0
      const spring = push[i]
      // In small steps: a slow frame would make the spring blow up
      for (let left = dt; left > 0; left -= 1 / 120) {
        const slice = Math.min(left, 1 / 120)
        spring.speed += (-190 * spring.at - 9 * spring.speed) * slice
        spring.at += spring.speed * slice
      }
      // Loose, it drifts. Pointed, it rests, to be easy to read and to click
      const freedom = this.isStill ? 0 : (0.075 - 0.035 * caught[i]) * (1 - 0.75 * grip[i])
      const { r } = seals[i]
      hold.x = r * freedom * 0.7 * Math.sin(phase * 0.62 + i * 2.1)
      hold.y = r * (freedom * Math.sin(phase * 0.95 - i * 1.15) + spring.at)
      hold.tilt = freedom * 1.1 * Math.sin(phase * 0.74 - i * 1.7) + spring.at * 0.5
    })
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
    const { seals, holds, grip, phase, unit, dense } = this
    const still = this.isStill ? 0 : 1
    const knots = PATH.map(([seal, x, y, freedom], i) => {
      const cx = seals[seal].x + holds[seal].x
      const cy = seals[seal].y + holds[seal].y
      // Two waves that run to the tip, never in step
      const along = Math.sin(phase * 0.83 - i * 0.72) + 0.5 * Math.sin(phase * 1.37 - i * 1.21 + 2)
      const across = Math.cos(phase * 0.71 - i * 0.85 + 1) + 0.5 * Math.sin(phase * 1.13 - i * 0.5)
      // What touches the pointed seal tightens around it
      const tight = 1 - 0.05 * grip[seal] * (1 - Math.min(1, freedom))
      const tip = Math.max(0, i - TIP_FROM + 1) / 6
      const sway = SWAY * freedom * still
      const right = x * tight + sway * along + tip * 0.1 * pointer.x
      return [
        cx + unit * (tip > 0 && right > CURL_FROM ? CURL_FROM + (right - CURL_FROM) * this.room : right),
        cy + unit * (y * tight + sway * across + tip * 0.08 * pointer.y)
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

  /** Winds the end up and lets it go. Coming in, it feels the air ahead instead. */
  private curl(length: number, pointer: { x: number; y: number }): void {
    if (this.isStill || length === 0) return
    const { spine, unit, phase, grip, entered } = this
    const home = clamp01((entered - (ENTRY_SECONDS - 1.2)) / 1.2)
    const feeling = 0.75 * Math.sin(phase * 2.1) + 0.45 * Math.sin(phase * 3.7 + 1)
    const winding = 0.8 + 0.7 * Math.sin(phase * 0.5) + 0.3 * Math.sin(phase * 1.31 + 1) + 0.25 * pointer.y - 0.7 * grip[3]
    const angle = feeling * (1 - home) + winding * home
    const reach = unit * (1.7 + 0.9 * home)
    const step = length / (SPINE_POINTS - 1)
    let [x, y] = [spine.x[0], spine.y[0]]
    for (let i = 1; i < SPINE_POINTS; i++) {
      const [dx, dy] = [spine.x[i] - x, spine.y[i] - y]
      ;[x, y] = [spine.x[i], spine.y[i]]
      const turn = angle * clamp01(1 - ((SPINE_POINTS - 1 - i) * step) / reach) ** 1.4
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
      spine.x[i] = spine.x[i - 1] + dx * cos - dy * sin
      spine.y[i] = spine.y[i - 1] + dx * sin + dy * cos
    }
  }

  /** The part that has come in, in even steps, with its width. */
  private cut(tip: number, pulse: number, pointer: { x: number; y: number }): void {
    const { spine, dense, unit, phase, seals, grip, wave } = this
    const whole = dense.s[DENSE_POINTS - 1]
    const until = Math.min(DENSE_POINTS - 2, Math.floor(tip * STEPS))
    const length = dense.s[until] + (dense.s[until + 1] - dense.s[until]) * (tip * STEPS - until)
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
      const held = seals.reduce((most, seal, at) => Math.max(most, grip[at] * Math.exp(-(((spine.x[i] - seal.x) / (seal.r * 1.5)) ** 2))), 0)
      const swell = wave.power * Math.exp(-(((spine.s[i] - wave.s) / (unit * 0.75)) ** 2))
      const breath = 1 + 0.07 * Math.sin(phase * 1.5 + spine.s[i] / (unit * 1.1)) + 0.08 * pulse + 0.07 * held + 0.2 * swell
      spine.w[i] = unit * thickness(rest) * breath * Math.min(1, length / unit)
    }
    this.curl(length, pointer)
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
