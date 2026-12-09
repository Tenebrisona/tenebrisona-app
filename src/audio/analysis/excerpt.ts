export const MAX_EXCERPT_SECONDS = 120
/** Enough for the overtones that matter; the analysis then has 4 times less to read. */
const TARGET_RATE = 12_000

/** The middle of a clip, in seconds: openings and endings often have no pulse. */
export function middleOf({ start, end }: { start: number; end: number }): { start: number; end: number } {
  const spare = Math.max(0, end - start - MAX_EXCERPT_SECONDS) / 2
  return { start: start + spare, end: end - spare }
}

/** Against the peak: over the hiss of a recording, and under the first instant of any beat. */
const SILENCE = 0.01
/** The peak of a whole file does not need every sample. */
const PEAK_STEP = 8

/** Where the silence at the beginning of a file ends, in seconds. Null when all of it is silent. */
export function firstSoundOf(channels: readonly Float32Array[], sampleRate: number): number | null {
  let peak = 0
  for (const samples of channels) {
    for (let i = 0; i < samples.length; i += PEAK_STEP) peak = Math.max(peak, Math.abs(samples[i]))
  }
  if (peak === 0) return null
  const starts = channels.map((samples) => samples.findIndex((sample) => Math.abs(sample) > peak * SILENCE)).filter((at) => at >= 0)
  return Math.min(...starts) / sampleRate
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
