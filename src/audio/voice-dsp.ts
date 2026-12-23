/** Longest delay of the pitch shifter. The voice is heard half of it late, on average. */
export const GRAIN_SECONDS = 0.05

const CURVE_SAMPLES = 4097
const MAX_DRIVE = 10
/** Below this the curve is practically a straight line. */
const MIN_DISTORTION = 0.02
/** Speech at this level leaves the distortion as loud as it entered, in every preset. */
export const SPEECH_LEVEL = 0.25
const MAX_FEEDBACK = 0.65

export const pitchRatio = (semitones: number): number => 2 ** (semitones / 12)

export interface GrainSweep {
  /** Sweeps per second. */
  rate: number
  /** The delay goes from `start` to `start + span`, in seconds. */
  start: number
  span: number
}

/** A delay that grows lowers the pitch, and one that shrinks raises it. */
export function grainSweep(semitones: number): GrainSweep {
  const slope = 1 - pitchRatio(semitones)
  return {
    rate: Math.abs(slope) / GRAIN_SECONDS,
    start: slope < 0 ? GRAIN_SECONDS : 0,
    span: slope < 0 ? -GRAIN_SECONDS : GRAIN_SECONDS
  }
}

/**
 * One sweep of the two delay lines, half a sweep apart: [position A, position B,
 * level A, level B]. A line is silent when its position jumps back, and the two
 * levels always add up to 1.
 */
export function grainTables(length: number): Float32Array<ArrayBuffer>[] {
  const position = (offset: number) => Float32Array.from({ length }, (_, i) => (i / length + offset) % 1)
  const level = (positions: Float32Array) => positions.map((p) => Math.sin(Math.PI * p) ** 2)
  const a = position(0)
  const b = position(0.5)
  return [a, b, level(a), level(b)]
}

/** An odd number of points puts one exactly at zero: silence in, silence out. */
export function distortionCurve(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(CURVE_SAMPLES)
  const center = (CURVE_SAMPLES - 1) / 2
  for (let i = 1; i <= center; i++) {
    const y = Math.tanh((MAX_DRIVE * i) / center)
    curve[center + i] = y
    curve[center - i] = -y
  }
  return curve
}

/**
 * Gains around the fixed curve. Unlike the curve, they can be ramped, so the
 * preset changes in the middle of a word without a click.
 */
export function distortionGains(distortion: number): { drive: number; makeup: number } {
  const drive = Math.min(1, Math.max(MIN_DISTORTION, distortion))
  return { drive, makeup: SPEECH_LEVEL / Math.tanh(MAX_DRIVE * drive * SPEECH_LEVEL) }
}

/** Level of each echo relative to the one before. Always below 1, so the echoes die out. */
export const echoFeedback = (amount: number): number => Math.min(1, Math.max(0, amount)) * MAX_FEEDBACK
