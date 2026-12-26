import { describe, expect, it, vi } from 'vitest'
import { MUSICAL_KEYS } from '../../shared/harmony'
import { analyze } from './analyze'
import { firstSoundOf, keepEvery, middleOf, reductionFor } from './excerpt'
import { estimateKey } from './key'
import { estimateTempo } from './tempo'
import {
  chords, clicks, drone, drums, MAJOR_PROGRESSIONS, MINOR_PROGRESSIONS, mix, noise, rain, RATE, silence, wind
} from './test-signals'

// Each one is seconds of arithmetic, and much more on a busy machine
vi.setConfig({ testTimeout: 60_000 })

describe('tempo', () => {
  it.each([50, 60, 72, 84.5, 90, 100, 120, 128, 140, 150])('finds clicks at %d BPM', (bpm) => {
    const estimate = estimateTempo(clicks(bpm, 20), RATE)!
    expect(Math.abs(estimate.bpm - bpm)).toBeLessThanOrEqual(0.2)
    expect(estimate.confidence).toBeGreaterThan(0.8)
  })

  // Hats twice per beat and two drums per bar: the beat is neither of them
  it.each([72, 84.5, 90, 100, 120, 128, 140])('finds the beat of drums at %d BPM, played by hand over chords', (bpm) => {
    const played = mix(drums(bpm, 20, 0.015), chords(9, MINOR_PROGRESSIONS[0], { seconds: 20, beat: 240 / bpm }))
    expect(Math.abs(estimateTempo(played, RATE)!.bpm - bpm)).toBeLessThanOrEqual(0.5)
  })

  it.each([160, 174, 190])('does not halve a very fast %d BPM', (bpm) => {
    expect(Math.abs(estimateTempo(clicks(bpm, 20), RATE)!.bpm - bpm)).toBeLessThanOrEqual(0.4)
  })

  it('finds a faint beat under noise', () => {
    const faint = mix(drums(90, 20, 0.01).map((sample) => sample * 0.15), noise(20, 5, 0.03))
    expect(Math.abs(estimateTempo(faint, RATE)!.bpm - 90)).toBeLessThanOrEqual(0.5)
  })
})

describe('key', () => {
  it.each(MUSICAL_KEYS.map((key, index) => [key, index] as const))('finds %s, also out of tune', (key, index) => {
    for (const progression of index < 12 ? MAJOR_PROGRESSIONS : MINOR_PROGRESSIONS) {
      for (const detune of [0, 0.3]) {
        expect(estimateKey(chords(index % 12, progression, { seconds: 12, detune }), RATE)?.key).toBe(key)
      }
    }
  })

  it('finds the key under drums and noise', () => {
    const played = mix(chords(4, MINOR_PROGRESSIONS[0], { seconds: 16 }), drums(120, 16), noise(16, 9, 0.05))
    expect(estimateKey(played, RATE)?.key).toBe('Em')
  })

  it('does not name a key from one or two notes, or from a cluster', () => {
    expect(estimateKey(drone([220], 10), RATE)).toBeNull()
    expect(estimateKey(drone([110, 165], 10), RATE)).toBeNull()
    expect(estimateKey(drone([220, 233.1, 246.9, 261.6, 277.2, 293.7], 10), RATE)).toBeNull()
  })
})

describe('sounds without an answer', () => {
  const nothing = { tempo: null, key: null }
  const run = (samples: Float32Array<ArrayBuffer>) => analyze({ samples, sampleRate: RATE })

  it.each([1, 2, 3, 4, 5, 6])('invents nothing for noise, rain and wind (%d)', (seed) => {
    for (const seconds of [6, 15]) {
      expect(run(new Float32Array(noise(seconds, seed)))).toEqual(nothing)
      expect(run(new Float32Array(rain(seconds, seed)))).toEqual(nothing)
      expect(run(new Float32Array(wind(seconds, seed)))).toEqual(nothing)
    }
  })

  it('invents nothing for silence or a file that is too short', () => {
    expect(run(new Float32Array(silence(20)))).toEqual(nothing)
    expect(run(new Float32Array(0))).toEqual(nothing)
    expect(run(new Float32Array(clicks(120, 3)))).toEqual(nothing)
    expect(run(new Float32Array(chords(0, MAJOR_PROGRESSIONS[0], { seconds: 2 })))).toEqual(nothing)
  })

  it('finds no pulse in held notes that shimmer', () => {
    expect(estimateTempo(drone([220, 221, 330], 15), RATE)).toBeNull()
  })
})

describe('excerpt', () => {
  it('takes up to two minutes from the middle of the clip', () => {
    expect(middleOf({ start: 10, end: 40 })).toEqual({ start: 10, end: 40 })
    expect(middleOf({ start: 10, end: 330 })).toEqual({ start: 110, end: 230 })
  })

  it('reduces any common sample rate to about 12 kHz', () => {
    expect([8000, 44_100, 48_000, 96_000, 192_000].map(reductionFor)).toEqual([1, 4, 4, 8, 16])
    expect([...keepEvery(Float32Array.of(0, 1, 2, 3, 4, 5, 6), 3)]).toEqual([0, 3])
  })
})

describe('the silence at the beginning', () => {
  it('ends with the first sound of any side, whatever the hiss under it', () => {
    const hiss = noise(3, 5, 0.002)
    const late = hiss.map((sample, i) => (i >= 1.5 * RATE ? 0.8 : sample))
    const early = hiss.map((sample, i) => (i >= 0.7 * RATE ? 0.8 : sample))
    expect(firstSoundOf([late], RATE)).toBeCloseTo(1.5, 3)
    expect(firstSoundOf([late, early], RATE)).toBeCloseTo(0.7, 3)
  })

  it('ends with the first beat', () => {
    expect(firstSoundOf([clicks(120, 3)], RATE)).toBeCloseTo(0.1, 2)
  })

  it('is not told for a silent file', () => {
    expect(firstSoundOf([silence(1), silence(1)], RATE)).toBeNull()
  })
})
