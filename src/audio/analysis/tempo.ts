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
/** Only swing is played past `FASTEST`. */
const FASTEST_SWING = 270
/** The speed most people tap to; it only finds a first candidate, which can still be halved or doubled. */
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
  /** Kicks, bass, snares and claps: what people tap to. */
  accents: Float32Array
  /** Snares and claps alone. */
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
  const beat = chooseOctave(rough, compareBeats(onsets, frameRate))
  const confidence = Math.min(1, support(beat, BEATS_COMPARED))
  if (!(confidence >= MIN_CONFIDENCE)) return null

  // A small error adds up over many beats, so distant ones tell close speeds apart.
  const available = Math.floor((similarity.length - 1) / ((60 * frameRate) / beat) / 1.02)
  const beats = Math.min(BEATS_REFINED, available)
  const refined = pick(beat * 0.98, beat * 1.02, 1.0005, (bpm) => support(bpm, beats))
  return { bpm: Math.round(refined * 10) / 10, confidence }
}

/** What tells a tempo from its double. Each value compares the rhythm with itself some beats later. */
interface BeatEvidence {
  /** Octaves above 85 BPM. */
  speed: number
  /** How much more the rhythm repeats on the beats than halfway between them. */
  onBeat: number
  /** How much more it repeats after half a beat than after a quarter. */
  onHalf: number
  /** How much the accents repeat halfway between the beats, as if they were beats too. */
  accentsBetween: number
  /** How much more the snares repeat every two beats than every one, as they do on the second and fourth. */
  backbeat: number
  /** How much the snares repeat halfway between the beats. */
  snaresBetween: number
  /** How much more the rhythm repeats after sixths of a beat than after quarters: swing heard at half its speed. */
  swing: number
  /** How much more the accents repeat after four beats than after two, as when four beats make the bar. */
  bar: number
}

function compareBeats({ all, accents, snares }: Onsets, frameRate: number): (bpm: number) => BeatEvidence {
  const longest = Math.ceil(((60 * frameRate) / SLOWEST) * 4.1)
  const [every, strong, back] = [all, accents, snares].map((values) => correlate(values, longest))
  return (bpm) => {
    // A short sound has no four beats to compare, and that says nothing about the bar
    const hasBar = (4 * 60 * frameRate) / bpm < strong.length - 1
    const after = (values: Float32Array, ...beats: number[]) =>
      beats.reduce((sum, beat) => sum + valueAt(values, (beat * 60 * frameRate) / bpm), 0) / beats.length
    return {
      speed: Math.log2(bpm / 85),
      onBeat: after(every, 1, 2, 3, 4) - after(every, 0.5, 1.5),
      onHalf: after(every, 0.5) - after(every, 0.25, 0.75),
      accentsBetween: after(strong, 0.5, 1.5),
      backbeat: after(back, 2, 4) - after(back, 1, 3),
      snaresBetween: after(back, 0.5, 1.5),
      swing: Math.max(0, after(every, 1 / 6, 5 / 6) - after(every, 0.25, 0.75)),
      bar: hasBar ? after(strong, 4) - after(strong, 2) : 0
    }
  }
}

/** Halves or doubles the candidate when the strong hits ask for it. */
function chooseOctave(candidate: number, evidenceAt: (bpm: number) => BeatEvidence): number {
  let bpm = candidate
  while (bpm / 2 >= SLOWEST) bpm /= 2
  let [best, total, highest] = [bpm, 0, 0]
  for (; bpm * 2 <= FASTEST_SWING * 1.01; bpm *= 2) {
    const evidence = evidenceAt(bpm)
    if (bpm * 2 > FASTEST * 1.01 && evidence.swing === 0) break
    total += oddsOfDouble(evidence)
    if (total > highest) [best, highest] = [bpm * 2, total]
  }
  return best
}

/**
 * Above zero when twice the speed is the better reading. The numbers come from a
 * logistic regression over the CALIBRATION songs of test-songs.ts, except the last two:
 * they were added later, and chosen with WIDE_TUNING and OCTAVE_TRAINING too.
 */
function oddsOfDouble(evidence: BeatEvidence): number {
  const { speed, onBeat, onHalf, accentsBetween, backbeat, snaresBetween, swing, bar } = evidence
  return 4.6 - 1.55 * speed - 10.3 * onBeat - 3.75 * onHalf + 5.95 * accentsBetween - 6.2 * backbeat - 7.4 * snaresBetween
    + 8 * swing - 5 * bar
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
    accents: center(lows.map((value, i) => value + broads[i])),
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
