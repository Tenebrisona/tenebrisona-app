/** Loudness of the line, in pixels: a burst when it is touched, a murmur while it is held, then silence. */
export const BURST_PX = 8
export const MURMUR_PX = 4.5

const FADE_SECONDS = 0.38
const POINTS = 120

export function fadeLoudness(loudness: number, rest: number, dt: number): number {
  return rest + (loudness - rest) * Math.exp(-dt / FADE_SECONDS)
}

/**
 * Height of a sound wave at `x` (0 to 1): a clean tone that travels along the line
 * while a slow beat swells and thins it. It is loudest near `focus` and silent at both ends.
 */
export function waveHeight(x: number, time: number, focus: number, cycles: number): number {
  const ends = Math.sin(Math.PI * x)
  const near = 0.55 + 0.45 * Math.exp(-(((x - focus) / 0.3) ** 2))
  const beat = 0.72 + 0.28 * Math.sin(2 * Math.PI * (1.6 * x + 0.7 * time))
  return ends * near * beat * Math.sin(2 * Math.PI * (cycles * x - 1.7 * time))
}

/** SVG path across a 100-unit wide box. `sag` bends the whole line, as a slack string. */
export function wavePath(
  middle: number,
  { loudness, sag, time, focus, cycles }: { loudness: number; sag: number; time: number; focus: number; cycles: number }
): string {
  let path = ''
  for (let i = 0; i <= POINTS; i++) {
    const x = i / POINTS
    const y = middle + sag * 4 * x * (1 - x) + loudness * waveHeight(x, time, focus, cycles)
    path += `${i === 0 ? 'M' : 'L'}${(x * 100).toFixed(2)} ${y.toFixed(2)}`
  }
  return path
}
