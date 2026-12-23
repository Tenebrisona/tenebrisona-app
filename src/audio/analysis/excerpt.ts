export const MAX_EXCERPT_SECONDS = 120
/** Enough for the overtones that matter; the analysis then has 4 times less to read. */
const TARGET_RATE = 12_000

/** The middle of a clip, in seconds: openings and endings often have no pulse. */
export function middleOf({ start, end }: { start: number; end: number }): { start: number; end: number } {
  const spare = Math.max(0, end - start - MAX_EXCERPT_SECONDS) / 2
  return { start: start + spare, end: end - spare }
}

/** How many samples become one. */
export function reductionFor(sampleRate: number): number {
  return Math.max(1, Math.round(sampleRate / TARGET_RATE))
}

export function keepEvery(samples: Float32Array, step: number): Float32Array<ArrayBuffer> {
  const kept = new Float32Array(Math.floor(samples.length / step))
  for (let i = 0; i < kept.length; i++) kept[i] = samples[i * step]
  return kept
}
