/** A plucked string seen from its middle: a damped harmonic oscillator, in pixels and seconds. */
export interface StringState {
  offset: number
  velocity: number
}

const FREQUENCY_HZ = 7.5
const DAMPING_RATIO = 0.055

const OMEGA = 2 * Math.PI * FREQUENCY_HZ
const OMEGA_DAMPED = OMEGA * Math.sqrt(1 - DAMPING_RATIO ** 2)

/** Exact solution, so the string moves the same at 60 Hz and at 144 Hz. */
export function stepString({ offset, velocity }: StringState, rest: number, dt: number): StringState {
  const x = offset - rest
  const decay = Math.exp(-DAMPING_RATIO * OMEGA * dt)
  const cos = Math.cos(OMEGA_DAMPED * dt)
  const sin = Math.sin(OMEGA_DAMPED * dt)
  const drag = DAMPING_RATIO * OMEGA
  return {
    offset: rest + decay * (x * cos + ((velocity + drag * x) / OMEGA_DAMPED) * sin),
    velocity: decay * (velocity * cos - ((drag * velocity + OMEGA ** 2 * x) / OMEGA_DAMPED) * sin)
  }
}

/** Size of the swing still left, in pixels. */
export function swing({ offset, velocity }: StringState, rest: number): number {
  return Math.hypot(offset - rest, velocity / OMEGA)
}

/** Speed that makes a resting string swing by `pixels`. */
export function pluckVelocity(pixels: number): number {
  return pixels * OMEGA
}
