/** Longest delay of the pitch shifter. The voice is heard half of it late, on average. */
export const GRAIN_SECONDS = 0.05

const CURVE_SAMPLES = 4097
/** Fine enough for the opening of the gate, close to zero. */
const GATE_POINTS = 16_385
const MAX_DRIVE = 10
/** Below this the curve is practically a straight line. */
const MIN_DISTORTION = 0.02
/** Speech at this level leaves the distortion as loud as it entered, in every preset. */
export const SPEECH_LEVEL = 0.25
const MAX_FEEDBACK = 0.65
/** Average level of a microphone where the gate opens: about -56 dB, under a whisper and over its hiss. */
const GATE_OPENS = 0.0015
/** The hiss stays, 20 dB down: total silence between two words sounds like a fault. */
export const GATE_FLOOR = 0.1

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

/**
 * From the average level to the gain of the gate. It is flat above the opening,
 * so the voice itself is never modulated.
 */
export function gateCurve(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(GATE_POINTS)
  const center = (GATE_POINTS - 1) / 2
  for (let i = 0; i < GATE_POINTS; i++) {
    const level = Math.max(0, i - center) / center
    const open = Math.min(1, Math.max(0, level / GATE_OPENS - 1))
    curve[i] = GATE_FLOOR + (1 - GATE_FLOOR) * open
  }
  return curve
}

/** Full-wave rectifier. */
export const rectifierCurve = (): Float32Array<ArrayBuffer> => Float32Array.of(1, 0, 1)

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

/** The other way around: how loud the echoes are when each one keeps this much of the one before. */
export const echoAmount = (feedback: number): number => Math.min(1, Math.max(0, feedback) / MAX_FEEDBACK)

/** Where the resonances of an average throat are, in Hz. */
export const FORMANTS = [500, 1500, 2500, 3500] as const
const FORMANT_DB = 9
/** Speech loses about this much at each octave above its first resonance. */
const SPEECH_SLOPE_DB = 7

export interface ThroatShape {
  /** What the resonances lose where they were, and gain where they go. */
  resonanceDb: number
  /** How far they go. */
  ratio: number
  /** The rest of the spectrum moves along with them. */
  tiltDb: number
}

/**
 * Moves the average spectrum of speech without moving its pitch: a larger throat
 * has lower resonances. At 0 every filter that uses this changes nothing.
 */
export const throatShape = (semitones: number): ThroatShape => ({
  resonanceDb: FORMANT_DB * Math.min(1, Math.abs(semitones) / 4),
  ratio: pitchRatio(semitones),
  tiltDb: (SPEECH_SLOPE_DB * semitones) / 12
})

/** Three turns of a record at 78 rpm. */
const RECORD_SECONDS = (3 * 60) / 78
const CRACKLES_PER_SECOND = 9
const CRACKLE_SECONDS = 0.0012

/** The surface of an old record, for a voice at 1: a hiss 26 dB under it, and crackles of every size up to 0.6. */
export function recordNoise(sampleRate: number): Float32Array<ArrayBuffer> {
  // Always the same record: the loudness measured for a voice stays true
  let seed = 1920
  const random = () => {
    seed = (seed * 48_271) % 2_147_483_647
    return seed / 2_147_483_647
  }
  const noise = Float32Array.from({ length: Math.round(RECORD_SECONDS * sampleRate) }, () => (random() * 2 - 1) * 0.087)
  const fall = CRACKLE_SECONDS * sampleRate
  for (let n = 0; n < RECORD_SECONDS * CRACKLES_PER_SECOND; n++) {
    const start = Math.floor(random() * (noise.length - 5 * fall))
    // Most of them are small
    const size = (0.1 + 0.5 * random() ** 3) * (random() < 0.5 ? -1 : 1)
    for (let i = 0; i < 5 * fall; i++) noise[start + i] += size * (random() * 2 - 1) * Math.exp(-i / fall)
  }
  return noise
}

export const REVERB_SECONDS = 1.8
const REVERB_DELAY_SECONDS = 0.012

/** The answer of a stone room, one channel for each side: noise that fades by 60 dB and loses its highs on the way. */
export function reverbTail(sampleRate: number): Float32Array<ArrayBuffer>[] {
  const length = Math.round(REVERB_SECONDS * sampleRate)
  const start = Math.round(REVERB_DELAY_SECONDS * sampleRate)
  return [1, 2].map((side) => {
    // Always the same room: the loudness measured for a voice stays true
    let seed = side * 7919
    let smooth = 0
    const tail = new Float32Array(length)
    for (let i = start; i < length; i++) {
      seed = (seed * 48_271) % 2_147_483_647
      const progress = (i - start) / (length - start)
      smooth += ((seed / 2_147_483_647) * 2 - 1 - smooth) * (0.5 - 0.4 * progress)
      tail[i] = smooth * 10 ** (-3 * progress)
    }
    return tail
  })
}
