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
/** The speed most people tap to; it only finds a first candidate, and `chooseBeat` has the last word. */
const PREFERRED = 110
const PRIOR_WIDTH = 1.2
const BEATS_COMPARED = 4
const BEATS_REFINED = 16
/** Rain and noise stay under half of this. */
const MIN_CONFIDENCE = 0.2
/** Mean rise per band of the strongest onsets. Steady drones shimmer far below it. */
const MIN_ONSET = 0.1
/** Kicks and bass, in Hz. */
const LOW_TOP = 150
/** Where a snare is loud and cymbals are not, in Hz. */
const SNARE_BAND = [600, 2000]

interface Onsets {
  /** Every onset, loud or soft. */
  all: Float32Array
  /** Kicks and bass. */
  lows: Float32Array
  /** Snares and claps, without the beater of the kicks. */
  snares: Float32Array
}

/** The pulse of a mono signal, or null when there is none. */
export function estimateTempo(samples: Float32Array, sampleRate: number): TempoEstimate | null {
  if (samples.length < MIN_SECONDS * sampleRate) return null
  const onsets = detectOnsets(samples, sampleRate)
  if (!onsets) return null
  const frameRate = sampleRate / HOP
  const similarity = correlate(onsets.all, Math.ceil(((60 * frameRate) / SLOWEST) * BEATS_REFINED * 1.02))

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
  if (!(support(rough, BEATS_COMPARED) >= MIN_CONFIDENCE)) return null
  const beat = chooseBeat(rough, onsets, frameRate)
  const confidence = Math.min(1, support(beat, BEATS_COMPARED))
  if (!(confidence >= MIN_CONFIDENCE)) return null

  // A small error adds up over many beats, so distant ones tell close speeds apart.
  const available = Math.floor((similarity.length - 1) / ((60 * frameRate) / beat) / 1.02)
  const beats = Math.min(BEATS_REFINED, available)
  const refined = pick(beat * 0.98, beat * 1.02, 1.0005, (bpm) => support(bpm, beats))
  return { bpm: Math.round(refined * 10) / 10, confidence }
}

/** The other levels of the same rhythm: halves and doubles, and thirds for swing, triplets and bars of three. */
const LEVELS = [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 4 / 3, 3 / 2, 2, 3, 4]

/** How much it counts that something repeats, or answers, after these beats. */
type Clue = [weight: number, ...beats: number[]]

/**
 * What makes a speed the beat, and not a part or a group of beats. The numbers come
 * from a logistic regression over the CALIBRATION and OCTAVE_TRAINING songs of the tests.
 */
const CLUES: Record<'speed' | 'all' | 'lows' | 'snares' | 'answers', Clue[]> = {
  /** Powers of the octaves above PREFERRED, instead of beats: people tap neither too slowly nor too fast. */
  speed: [[1.77, 1], [-1.19, 2]],
  /** Everything repeats on the beats, and less in their quarters, thirds and sixths. */
  all: [[5.49, 1, 2, 3, 4], [0.22, 0.5, 1.5], [-2.36, 0.25, 0.75], [-3.23, 1 / 3, 2 / 3, 4 / 3, 5 / 3], [-2.01, 1 / 6, 5 / 6]],
  /** Kicks and bass draw the bar, of three or four beats. */
  lows: [[-4.1, 0.5, 1.5], [-1.22, 1], [2.65, 3], [3.01, 4]],
  /** Snares fall on the second and the fourth beats, so they repeat every two. */
  snares: [[-1.27, 0.5, 1.5], [-1.06, 1], [5.04, 2], [-0.55, 3], [2.31, 4]],
  /** From a kick to a snare, or back: one beat or three, or half of one when both are syncopated. */
  answers: [[5.02, 0.5, 1.5], [4.49, 1], [-0.48, 2], [1.82, 3], [1.48, 4]]
}

/** The level of the rhythm that a listener would tap to. */
function chooseBeat(candidate: number, { all, lows, snares }: Onsets, frameRate: number): number {
  const longest = Math.ceil(((60 * frameRate) / SLOWEST) * 4.1)
  const similarities = {
    all: correlate(all, longest),
    lows: correlate(lows, longest),
    snares: correlate(snares, longest),
    answers: correlatePair(lows, snares, longest)
  }
  const score = (bpm: number) => {
    const octaves = Math.log2(bpm / PREFERRED)
    let total = CLUES.speed.reduce((sum, [weight, power]) => sum + weight * octaves ** power, 0)
    for (const [part, similarity] of Object.entries(similarities)) {
      for (const [weight, ...beats] of CLUES[part as keyof typeof similarities]) {
        const repeats = beats.reduce((sum, beat) => sum + valueAt(similarity, (beat * 60 * frameRate) / bpm), 0)
        total += (weight * repeats) / beats.length
      }
    }
    return total
  }
  return LEVELS.map((level) => candidate * level)
    .filter((bpm) => bpm >= SLOWEST * 0.99 && bpm <= FASTEST * 1.01)
    .reduce((best, bpm) => (score(bpm) > score(best) ? bpm : best), candidate)
}

/** Onset strength over time, around zero: how much the spectrum rises in each frame. */
function detectOnsets(samples: Float32Array, sampleRate: number): Onsets | null {
  let peak = 0
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
  if (peak < 0.001) return null

  const spectrum = createSpectrum(FRAME)
  const binOf = (frequency: number) => Math.round((frequency * FRAME) / sampleRate)
  const lowEnd = binOf(LOW_TOP)
  const [snareStart, snareEnd] = SNARE_BAND.map(binOf)
  const count = Math.floor((samples.length - FRAME) / HOP) + 1
  // Notes rise at a few frequencies; a snare rises in its whole band, so even the median moves
  const [rises, low, broad] = [new Float32Array(count), new Float32Array(count), new Float32Array(count)]
  const previous = new Float32Array(FRAME / 2)
  const previousPower = new Float32Array(FRAME / 2)
  const snareRises = new Float32Array(snareEnd - snareStart)
  for (let frame = 0; frame < count; frame++) {
    const magnitudes = spectrum(samples, frame * HOP)
    let rise = 0
    let lowRise = 0
    for (let bin = 1; bin < magnitudes.length; bin++) {
      const relative = magnitudes[bin] / peak
      const level = Math.log1p(1000 * relative)
      rise += Math.max(0, level - previous[bin])
      previous[bin] = level
      if (bin >= snareEnd) continue
      const power = relative * relative
      const louder = Math.max(0, power - previousPower[bin])
      previousPower[bin] = power
      if (bin <= lowEnd) lowRise += louder
      if (bin >= snareStart) snareRises[bin - snareStart] = louder
    }
    if (frame === 0) continue
    rises[frame] = rise / magnitudes.length
    low[frame] = lowRise
    broad[frame] = snareRises.sort()[snareRises.length >> 1]
  }

  if (percentile(rises, 0.99) < MIN_ONSET) return null
  const [lows, broads] = [accentsOf(low), accentsOf(broad)]
  return {
    all: center(smooth(aboveSurroundings(rises))),
    lows: center(lows),
    // The beater of a kick is broad too, but it comes with a low sound
    snares: center(broads.map((value, i) => Math.max(0, value - lows[i])))
  }
}

/** The same scale for every band, and no single crash that outweighs the rest. */
function accentsOf(rises: Float32Array): Float32Array {
  const top = percentile(rises, 0.98)
  const accents = smooth(aboveSurroundings(rises.map((value) => Math.min(value, top))))
  const spread = Math.sqrt(center(accents).reduce((sum, value) => sum + value * value, 0) / accents.length)
  return spread > 0 ? accents.map((value) => value / spread) : accents
}

function percentile(values: Float32Array, part: number): number {
  return Float32Array.from(values).sort()[Math.floor(values.length * part)]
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
  const result = follow(values, values, longest)
  const power = result[0]
  return power > 0 ? result.map((value) => value / power) : result
}

/** How much each of the two follows the other after each delay, on the same scale as `correlate`. */
function correlatePair(first: Float32Array, second: Float32Array, longest: number): Float32Array {
  const back = follow(second, first, longest)
  const scale = 2 * Math.sqrt(follow(first, first, 0)[0] * follow(second, second, 0)[0])
  return follow(first, second, longest).map((value, i) => (scale > 0 ? (value + back[i]) / scale : 0))
}

/** The average of one signal times what another does after each delay, in frames. */
function follow(values: Float32Array, later: Float32Array, longest: number): Float32Array {
  const last = Math.min(longest, Math.floor(values.length / 2))
  const result = new Float32Array(last + 1)
  for (let delay = 0; delay <= last; delay++) {
    let sum = 0
    for (let i = delay; i < values.length; i++) sum += later[i] * values[i - delay]
    result[delay] = sum / (values.length - delay)
  }
  return result
}

function valueAt(values: Float32Array, position: number): number {
  const index = Math.floor(position)
  if (index + 1 >= values.length) return 0
  const mix = position - index
  return values[index] * (1 - mix) + values[index + 1] * mix
}
