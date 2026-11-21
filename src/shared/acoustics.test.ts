import { describe, expect, it } from 'vitest'
import { createAcoustics } from './acoustics'

const { ROOM_DELAY_SECONDS, ROOM_SECONDS, stoneRoom, swingOf, TURNTABLE, TURNTABLE_DELAY_SECONDS, valveCurve } = createAcoustics()

const RATE = 48_000
const power = (samples: Float32Array) => samples.reduce((sum, x) => sum + x * x, 0) / samples.length
/** How much of the sound changes from one sample to the next: more in the highs. */
const brightness = (samples: Float32Array) => power(samples.map((x, i) => (i === 0 ? 0 : x - samples[i - 1]))) / power(samples)

describe('the stone room', () => {
  const [left, right] = stoneRoom(RATE)
  const at = (seconds: number) => Math.round(seconds * RATE)

  it('is silent until the first wall answers', () => {
    expect(left.length).toBe(at(ROOM_SECONDS))
    expect(left.slice(0, at(ROOM_DELAY_SECONDS)).every((x) => x === 0)).toBe(true)
    expect(power(left.slice(at(ROOM_DELAY_SECONDS), at(0.03)))).toBeGreaterThan(0)
  })

  it('dies out, and gets darker as it does', () => {
    const [early, late] = [left.slice(at(0.15), at(0.4)), left.slice(at(1.3), at(1.6))]
    expect(10 * Math.log10(power(early) / power(late))).toBeGreaterThan(30)
    expect(brightness(late)).toBeLessThan(brightness(early))
  })

  it('is the same each time, and not the same on both sides', () => {
    expect(stoneRoom(RATE)).toEqual([left, right])
    expect(left).not.toEqual(right)
  })

  it('leaves music about as loud as it was, with less of the highs', () => {
    // What a ConvolverNode does to an answer before it uses it
    const scale = (0.00125 / Math.sqrt((power(left) + power(right)) / 2)) * (44_100 / RATE)
    const amount = 0.6
    const levelNear = (center: number) => {
      const powers = Array.from({ length: 24 }, (_, i) => {
        const turn = (2 * Math.PI * center * 2 ** (i / 24 - 0.5)) / RATE
        let [re, im] = [0, 0]
        left.forEach((x, n) => {
          re += x * Math.cos(turn * n)
          im += x * Math.sin(turn * n)
        })
        return (re * scale * amount + 1 - 0.6 * amount) ** 2 + (im * scale * amount) ** 2
      })
      return 10 * Math.log10(powers.reduce((sum, x) => sum + x, 0) / powers.length)
    }
    for (const center of [125, 500, 1000]) expect(Math.abs(levelNear(center)), `${center} Hz`).toBeLessThan(2)
    expect(levelNear(4000)).toBeLessThan(-3)
  })

  it('never passes full scale at another rate', () => {
    for (const rate of [8000, 44_100, 96_000]) {
      for (const side of stoneRoom(rate)) expect(side.every((x) => Number.isFinite(x) && Math.abs(x) < 1), `${rate}`).toBe(true)
    }
  })
})

describe('the old machine', () => {
  it('bends one side of the wave before the other, and leaves silence as it is', () => {
    const curve = valveCurve()
    const middle = (curve.length - 1) / 2
    expect(curve[middle]).toBe(0)
    expect(curve.every((x, i) => i === 0 || x > curve[i - 1])).toBe(true)
    // A quiet sound keeps its level
    expect((curve[middle + 20] - curve[middle - 20]) / (40 / middle)).toBeCloseTo(1, 1)
    expect(Math.abs(curve[0])).toBeGreaterThan(curve[curve.length - 1] * 1.1)
    expect(Math.max(...curve.map(Math.abs))).toBeLessThanOrEqual(1)
  })

  it('misses its speed by less than a tenth of a semitone, and never runs out of delay', () => {
    const swing = TURNTABLE.reduce((sum, turn) => sum + swingOf(turn), 0)
    expect(swing).toBeLessThan(TURNTABLE_DELAY_SECONDS)
    expect(12 * Math.log2(1 + TURNTABLE.reduce((sum, { depth }) => sum + depth, 0))).toBeLessThan(0.1)
  })
})
