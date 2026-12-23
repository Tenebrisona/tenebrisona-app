import { createSpectrum } from './spectrum'

export interface TempoEstimate {
  bpm: number
  /** From 0 to 1: how much of the rhythm repeats at this speed. */
  confidence: number
}

const FRAME = 512
const HOP = 128
const MIN_SECONDS = 6
const SLOWEST = 50
const FASTEST = 200
/** The speed most people tap to; it only decides between a tempo and its half or double. */
const PREFERRED = 110
const PRIOR_WIDTH = 1.2
const BEATS_COMPARED = 4
const BEATS_REFINED = 16
/** Rain and noise stay under half of this. */
const MIN_CONFIDENCE = 0.2
/** Mean rise per band of the strongest onsets. Steady drones shimmer far below it. */
const MIN_ONSET = 0.1

/** The pulse of a mono signal, or null when there is none. */
export function estimateTempo(samples: Float32Array, sampleRate: number): TempoEstimate | null {
  if (samples.length < MIN_SECONDS * sampleRate) return null
  const onsets = detectOnsets(samples)
  if (!onsets) return null
  const frameRate = sampleRate / HOP
  const similarity = correlate(onsets, Math.ceil(((60 * frameRate) / SLOWEST) * BEATS_REFINED * 1.02))

  const support = (bpm: number, beats: number) => {
    let sum = 0
    for (let beat = 1; beat <= beats; beat++) sum += valueAt(similarity, (beat * 60 * frameRate) / bpm)
    return sum / beats
  }
  const pick = (from: number, to: number, ratio: number, score: (bpm: number) => number) => {
    let best = from
    for (let bpm = from; bpm <= to; bpm *= ratio) if (score(bpm) > score(best)) best = bpm
    return best
  }

  const rough = pick(SLOWEST, FASTEST, 1.005, (bpm) => {
    const octaves = Math.log2(bpm / PREFERRED) / PRIOR_WIDTH
    return Math.max(0, support(bpm, BEATS_COMPARED)) ** 2 * Math.exp(-0.5 * octaves * octaves)
  })
  const confidence = Math.min(1, support(rough, BEATS_COMPARED))
  if (!(confidence >= MIN_CONFIDENCE)) return null

  // A small error adds up over many beats, so distant ones tell close speeds apart.
  const available = Math.floor((similarity.length - 1) / ((60 * frameRate) / rough) / 1.02)
  const beats = Math.min(BEATS_REFINED, available)
  const refined = pick(rough * 0.98, rough * 1.02, 1.0005, (bpm) => support(bpm, beats))
  return { bpm: Math.round(refined * 10) / 10, confidence }
}

/** Onset strength over time, around zero: how much the spectrum rises in each frame. */
function detectOnsets(samples: Float32Array): Float32Array | null {
  let peak = 0
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
  if (peak < 0.001) return null

  const spectrum = createSpectrum(FRAME)
  const count = Math.floor((samples.length - FRAME) / HOP) + 1
  const rises = new Float32Array(count)
  const previous = new Float32Array(FRAME / 2)
  for (let frame = 0; frame < count; frame++) {
    const magnitudes = spectrum(samples, frame * HOP)
    let rise = 0
    for (let bin = 1; bin < magnitudes.length; bin++) {
      const level = Math.log1p((1000 * magnitudes[bin]) / peak)
      rise += Math.max(0, level - previous[bin])
      previous[bin] = level
    }
    rises[frame] = frame === 0 ? 0 : rise / magnitudes.length
  }

  const strongest = Float32Array.from(rises).sort()[Math.floor(count * 0.99)]
  if (strongest < MIN_ONSET) return null
  return center(smooth(aboveSurroundings(rises)))
}

/** Keeps only what stands out from the half second on each side. */
function aboveSurroundings(values: Float32Array): Float32Array {
  const reach = 47
  const sums = new Float64Array(values.length + 1)
  values.forEach((value, i) => (sums[i + 1] = sums[i] + value))
  return values.map((value, i) => {
    const from = Math.max(0, i - reach)
    const to = Math.min(values.length, i + reach + 1)
    return Math.max(0, value - (sums[to] - sums[from]) / (to - from))
  })
}

/** Lets beats played slightly early or late still line up. */
function smooth(values: Float32Array): Float32Array {
  const at = (i: number) => values[i] ?? 0
  return values.map((value, i) => (at(i - 2) + 4 * at(i - 1) + 6 * value + 4 * at(i + 1) + at(i + 2)) / 16)
}

function center(values: Float32Array): Float32Array {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  return values.map((value) => value - mean)
}

/** Similarity with itself after each delay, in frames; 1 is identical. */
function correlate(values: Float32Array, longest: number): Float32Array {
  const last = Math.min(longest, Math.floor(values.length / 2))
  const result = new Float32Array(last + 1)
  for (let delay = 0; delay <= last; delay++) {
    let sum = 0
    for (let i = delay; i < values.length; i++) sum += values[i] * values[i - delay]
    result[delay] = sum / (values.length - delay)
  }
  const power = result[0]
  return power > 0 ? result.map((value) => value / power) : result
}

function valueAt(values: Float32Array, position: number): number {
  const index = Math.floor(position)
  if (index + 1 >= values.length) return 0
  const mix = position - index
  return values[index] * (1 - mix) + values[index + 1] * mix
}
