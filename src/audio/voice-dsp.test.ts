import { describe, expect, it } from 'vitest'
import { recordNoise } from './acoustic-dsp'
import {
  distortionCurve, distortionGains, echoAmount, echoFeedback, GATE_FLOOR, gateCurve, GRAIN_SECONDS, grainSweep, grainTables, pitchRatio,
  reverbTail, SPEECH_LEVEL, throatShape
} from './voice-dsp'

const SAMPLE_RATE = 48_000

/** What the two delay lines do to a sine wave, straight from the tables. */
function shiftTone(frequency: number, semitones: number): Float32Array {
  const { rate, start, span } = grainSweep(semitones)
  const [positionA, positionB, levelA, levelB] = grainTables(SAMPLE_RATE)
  return Float32Array.from({ length: SAMPLE_RATE / 4 }, (_, i) => {
    const at = Math.floor(i * rate) % SAMPLE_RATE
    const line = (position: Float32Array, level: Float32Array) =>
      level[at] * Math.sin(2 * Math.PI * frequency * (i / SAMPLE_RATE - start - span * position[at]))
    return line(positionA, levelA) + line(positionB, levelB)
  })
}

function energyAt(samples: Float32Array, frequency: number): number {
  let re = 0
  let im = 0
  samples.forEach((x, i) => {
    const angle = (2 * Math.PI * frequency * i) / SAMPLE_RATE
    re += x * Math.cos(angle)
    im += x * Math.sin(angle)
  })
  return Math.hypot(re, im)
}

describe('pitch shifter', () => {
  it('turns semitones into a frequency ratio', () => {
    expect(pitchRatio(0)).toBe(1)
    expect(pitchRatio(12)).toBe(2)
    expect(pitchRatio(-12)).toBe(0.5)
  })

  it('stays inside the delay, and stands still without a shift', () => {
    for (let semitones = -12; semitones <= 12; semitones++) {
      const { rate, start, span } = grainSweep(semitones)
      for (const edge of [start, start + span]) {
        expect(edge).toBeGreaterThanOrEqual(0)
        expect(edge).toBeLessThanOrEqual(GRAIN_SECONDS)
      }
      // The slope of the delay is what changes the pitch
      expect(1 - rate * span).toBeCloseTo(pitchRatio(semitones), 10)
    }
    expect(grainSweep(0).rate).toBe(0)
  })

  it('crossfades at a constant level, silent at each jump', () => {
    const [a, b, levelA, levelB] = grainTables(1000)
    levelA.forEach((level, i) => expect(level + levelB[i]).toBeCloseTo(1, 5))
    expect(levelA[a.indexOf(0)]).toBeCloseTo(0, 5)
    expect(levelB[b.indexOf(0)]).toBeCloseTo(0, 5)
  })

  it.each([-12, -8, -4, -2, 5, 12])('moves a 440 Hz tone by %i semitones', (semitones) => {
    const samples = shiftTone(440, semitones)
    let peak = { frequency: 0, energy: 0 }
    for (let frequency = 150; frequency <= 1000; frequency += 4) {
      const energy = energyAt(samples, frequency)
      if (energy > peak.energy) peak = { frequency, energy }
    }
    // The jumps move the peak by up to one sweep
    expect(Math.abs(peak.frequency - 440 * pitchRatio(semitones))).toBeLessThanOrEqual(grainSweep(semitones).rate + 4)
  })
})

describe('distortion', () => {
  const curve = distortionCurve()

  it('keeps silence silent: an odd number of points, with zero in the middle', () => {
    expect(curve.length % 2).toBe(1)
    expect(curve[(curve.length - 1) / 2]).toBe(0)
    expect(curve.every((y, i) => y + curve[curve.length - 1 - i] === 0)).toBe(true)
  })

  it('always rises and never passes full scale', () => {
    expect(curve.every((y, i) => i === 0 || y >= curve[i - 1])).toBe(true)
    expect(curve[curve.length - 1]).toBeLessThanOrEqual(1)
  })

  it.each([0, 0.15, 0.3, 0.6, 0.9, 1])('keeps speech at the same level with distortion %d', (distortion) => {
    const { drive, makeup } = distortionGains(distortion)
    // Between two points, the WaveShaper draws a line
    const at = (x: number) => {
      const position = ((x * drive + 1) / 2) * (curve.length - 1)
      const i = Math.min(Math.floor(position), curve.length - 2)
      return (curve[i] + (curve[i + 1] - curve[i]) * (position - i)) * makeup
    }
    expect(at(SPEECH_LEVEL)).toBeCloseTo(SPEECH_LEVEL, 3)
    expect(at(1)).toBeLessThanOrEqual(1)
  })
})

it('the gate is closed for the hiss, open for a whisper, and flat above it', () => {
  const curve = gateCurve()
  const at = (db: number) => curve[Math.round(((10 ** (db / 20) + 1) / 2) * (curve.length - 1))]
  expect(at(-Infinity)).toBeCloseTo(GATE_FLOOR)
  expect(at(-62)).toBeCloseTo(GATE_FLOOR)
  for (const db of [-48, -40, -20, 0]) expect(at(db)).toBe(1)
})

it('echoes always die out', () => {
  expect(echoFeedback(0)).toBe(0)
  for (const amount of [0.3, 1, 5]) expect(echoFeedback(amount)).toBeLessThan(0.7)
})

it('keeps the loudness of the echoes and how long they last in step, as the native voices have them', () => {
  for (const amount of [0, 0.3, 0.7, 1]) expect(echoAmount(echoFeedback(amount))).toBeCloseTo(amount)
  expect(echoAmount(0.9)).toBe(1)
})

it('a throat of the same size changes nothing, and a larger one has lower resonances', () => {
  expect(throatShape(0)).toEqual({ resonanceDb: 0, ratio: 1, tiltDb: 0 })
  expect(throatShape(-12)).toMatchObject({ ratio: 0.5 })
  expect(throatShape(-12).tiltDb).toBeLessThan(0)
})

it('the record hisses far under the voice, crackles above the hiss, and is the same each time', () => {
  const noise = recordNoise(SAMPLE_RATE)
  const rms = Math.sqrt(noise.reduce((sum, x) => sum + x * x, 0) / noise.length)
  const peak = noise.reduce((max, x) => Math.max(max, Math.abs(x)), 0)
  expect(20 * Math.log10(rms)).toBeLessThan(-24)
  expect(peak).toBeGreaterThan(rms * 5)
  expect(peak).toBeLessThan(0.7)
  expect(recordNoise(SAMPLE_RATE)).toEqual(noise)
})

it('the room fades away, is the same each time, and has no direct sound of its own', () => {
  const [left, right] = reverbTail(8000)
  const power = (from: number, to: number) => left.slice(from, to).reduce((sum, x) => sum + x * x, 0)
  expect(left[0]).toBe(0)
  expect(power(100, 2000)).toBeGreaterThan(power(-2000, left.length) * 1000)
  expect(reverbTail(8000)).toEqual([left, right])
  expect(left).not.toEqual(right)
})
