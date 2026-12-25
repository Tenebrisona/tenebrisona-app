/** The numbers of a stone room and of an old machine. They are always the same, so a sound never changes by itself. */

/** From the sound to the last of the echo, 60 dB lower. */
export const ROOM_SECONDS = 1.8
/** What the first wall takes to answer. */
export const ROOM_DELAY_SECONDS = 0.022
/** The first walls, in seconds and from 0 to 1, for each side. */
const WALLS = [
  [[0.022, 0.8], [0.037, 0.5], [0.058, 0.35]],
  [[0.026, 0.75], [0.041, 0.55], [0.067, 0.3]]
] as const

/** The answer of a crypt of wet stone, one channel for each side: a few walls, and then a dark tail. */
export function stoneRoom(sampleRate: number): Float32Array<ArrayBuffer>[] {
  const length = Math.round(ROOM_SECONDS * sampleRate)
  const start = Math.round(ROOM_DELAY_SECONDS * sampleRate)
  return WALLS.map((walls, side) => {
    const answer = new Float32Array(length)
    let seed = (side + 1) * 1925
    let [smooth, smoother] = [0, 0]
    for (let i = start; i < length; i++) {
      seed = (seed * 48_271) % 2_147_483_647
      const progress = (i - start) / (length - start)
      // Water and stone keep less of the highs at each turn. The pole is of 48 kHz: another rate moves it little
      const open = 0.3 * 0.12 ** progress
      smooth += ((seed / 2_147_483_647) * 2 - 1 - smooth) * open
      smoother += (smooth - smoother) * open
      // The echo grows before it falls: far walls answer later than near ones
      const rise = Math.min(1, (i - start) / (0.05 * sampleRate))
      answer[i] = (smoother / open) * rise * 0.1 * 10 ** (-3 * progress)
    }
    for (const [seconds, level] of walls) {
      const at = Math.round(seconds * sampleRate)
      // Not a click: a wall also takes the highs
      for (let i = 0; i < 24; i++) answer[at + i] += (level / 12) * Math.sin((Math.PI * (i + 0.5)) / 24) ** 2
    }
    return answer
  })
}

const CURVE_SAMPLES = 2049
const VALVE_DRIVE = 1.8
/** Where the valve rests: off the center, so that one side of the wave bends before the other. */
const VALVE_BIAS = 0.25

/** A valve that is a little too hot. A low level passes as it is, and silence stays silence. */
export function valveCurve(): Float32Array<ArrayBuffer> {
  const rest = Math.tanh(VALVE_BIAS)
  const slope = VALVE_DRIVE * (1 - rest ** 2)
  const curve = Float32Array.from({ length: CURVE_SAMPLES }, (_, i) =>
    (Math.tanh((VALVE_DRIVE * (2 * i - (CURVE_SAMPLES - 1))) / (CURVE_SAMPLES - 1) + VALVE_BIAS) - rest) / slope)
  curve[(CURVE_SAMPLES - 1) / 2] = 0
  return curve
}

/** How the turntable misses its speed: slowly at each turn of a 78, and fast by its gears. `depth` is a part of the speed. */
export const TURNTABLE = [{ hz: 1.3, depth: 0.0035 }, { hz: 7.1, depth: 0.0012 }] as const

/** The swing of a delay that changes the speed by `depth`, in seconds. */
export const swingOf = ({ hz, depth }: { hz: number; depth: number }): number => depth / (2 * Math.PI * hz)
/** In the middle of the swing. */
export const TURNTABLE_DELAY_SECONDS = 0.002
