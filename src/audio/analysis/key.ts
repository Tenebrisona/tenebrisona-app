import { MUSICAL_KEYS } from '../../shared/harmony'
import type { MusicalKey } from '../../shared/harmony'
import { createSpectrum } from './spectrum'

export interface KeyEstimate {
  key: MusicalKey
  /** From 0 to 1: how well the notes fit this key, and no other. */
  confidence: number
}

const FRAME = 8192
const HOP = 4096
const MIN_SECONDS = 4
const LOWEST = 100
const HIGHEST = 2000
/** A partial of a note rises this much above its surroundings. Noise almost never does. */
const PROMINENCE = 4
const SURROUNDINGS = 24
const MIN_TONAL_FRAMES = 0.25
/** One or two notes fit many keys. */
const MIN_NOTES = 3
const MIN_CORRELATION = 0.6
/** Lead over the second key that makes the first one certain. */
const CLEAR_LEAD = 0.08
const MIN_CONFIDENCE = 0.2

/** How much each degree of the scale belongs to a key (Krumhansl and Kessler, 1982). */
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

interface Partial {
  /** In semitones from C-1, with a fraction. */
  pitch: number
  weight: number
}

/** The key of a mono signal, or null when no key is clear. */
export function estimateKey(samples: Float32Array, sampleRate: number): KeyEstimate | null {
  if (samples.length < MIN_SECONDS * sampleRate) return null
  const partials = findPartials(samples, sampleRate)
  if (!partials) return null
  const notes = countNotes(partials)
  const loudest = Math.max(...notes)
  if (notes.filter((weight) => weight > loudest * 0.15).length < MIN_NOTES) return null

  const ranking = MUSICAL_KEYS.map((key, index) => {
    const profile = index < 12 ? MAJOR : MINOR
    return { key, fit: correlation(notes, notes.map((_, note) => profile[(note - index + 24) % 12])) }
  }).sort((a, b) => b.fit - a.fit)
  const [{ key, fit }, second] = ranking
  const confidence = fit * Math.min(1, (fit - second.fit) / CLEAR_LEAD)
  return fit >= MIN_CORRELATION && confidence >= MIN_CONFIDENCE ? { key, confidence } : null
}

/** Null when too little of the signal has notes. */
function findPartials(samples: Float32Array, sampleRate: number): Partial[] | null {
  const spectrum = createSpectrum(FRAME)
  const binWidth = sampleRate / FRAME
  const first = Math.ceil(LOWEST / binWidth)
  const last = Math.floor(HIGHEST / binWidth)
  const partials: Partial[] = []
  let frames = 0
  let tonalFrames = 0

  for (let start = 0; start + FRAME <= samples.length; start += HOP) {
    frames++
    const magnitudes = spectrum(samples, start)
    const found = partials.length
    let loudest = 0
    for (let bin = first; bin <= last; bin++) loudest = Math.max(loudest, magnitudes[bin])
    if (loudest < 0.0005) continue

    for (let bin = first; bin <= last; bin++) {
      const magnitude = magnitudes[bin]
      if (magnitude < loudest * 0.03 || magnitude <= magnitudes[bin - 1] || magnitude < magnitudes[bin + 1]) continue
      if (magnitude < PROMINENCE * meanAround(magnitudes, bin)) continue
      const frequency = (bin + peakOffset(magnitudes, bin)) * binWidth
      partials.push({ pitch: 69 + 12 * Math.log2(frequency / 440), weight: Math.sqrt(magnitude) })
    }
    if (partials.length > found) tonalFrames++
  }
  return frames > 0 && tonalFrames / frames >= MIN_TONAL_FRAMES ? partials : null
}

/** Strength of each of the 12 notes, from C. */
function countNotes(partials: Partial[]): number[] {
  // Recordings can be tuned away from 440 Hz: all the notes then share the same deviation.
  let x = 0
  let y = 0
  for (const { pitch, weight } of partials) {
    x += weight * Math.cos(2 * Math.PI * pitch)
    y += weight * Math.sin(2 * Math.PI * pitch)
  }
  const tuning = Math.atan2(y, x) / (2 * Math.PI)
  const notes = new Array<number>(12).fill(0)
  for (const { pitch, weight } of partials) notes[Math.round(pitch - tuning) % 12] += weight
  return notes
}

function meanAround(values: Float32Array, center: number): number {
  const from = Math.max(0, center - SURROUNDINGS)
  const to = Math.min(values.length, center + SURROUNDINGS + 1)
  let sum = 0
  for (let i = from; i < to; i++) sum += values[i]
  return sum / (to - from)
}

/** Distance from the bin to the real top of the peak, by the parabola through its neighbours. */
function peakOffset(magnitudes: Float32Array, bin: number): number {
  const [left, top, right] = [-1, 0, 1].map((step) => Math.log(magnitudes[bin + step] + 1e-12))
  return (left - right) / (2 * (left - 2 * top + right))
}

function correlation(a: number[], b: number[]): number {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  const [meanA, meanB] = [mean(a), mean(b)]
  let [both, squaresA, squaresB] = [0, 0, 0]
  a.forEach((value, i) => {
    both += (value - meanA) * (b[i] - meanB)
    squaresA += (value - meanA) ** 2
    squaresB += (b[i] - meanB) ** 2
  })
  return squaresA > 0 && squaresB > 0 ? both / Math.sqrt(squaresA * squaresB) : 0
}
