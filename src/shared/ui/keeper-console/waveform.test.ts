import { expect, it } from 'vitest'
import { BURST_PX, MURMUR_PX, fadeLoudness, waveHeight, wavePath } from './waveform'

const samples = Array.from({ length: 101 }, (_, i) => i / 100)

it('stays tied at both ends and within its loudness', () => {
  for (const time of [0, 0.37, 2.9]) {
    expect(waveHeight(0, time, 0.5, 7)).toBeCloseTo(0)
    expect(waveHeight(1, time, 0.5, 7)).toBeCloseTo(0)
    for (const x of samples) expect(Math.abs(waveHeight(x, time, 0.5, 7))).toBeLessThanOrEqual(1)
  }
})

it('has many crests, as a sound and not as a single bend', () => {
  const heights = samples.map((x) => waveHeight(x, 0.4, 0.5, 7))
  const crossings = heights.filter((h, i) => i > 0 && h * heights[i - 1] < 0).length
  expect(crossings).toBeGreaterThan(11)
})

it('fades to a murmur while held and to silence when released, at any refresh rate', () => {
  const fade = (from: number, rest: number, hertz: number) => {
    let loudness = from
    for (let i = 0; i < hertz; i++) loudness = fadeLoudness(loudness, rest, 1 / hertz)
    return loudness
  }
  expect(fade(BURST_PX, MURMUR_PX, 60)).toBeCloseTo(fade(BURST_PX, MURMUR_PX, 144), 6)
  expect(fade(BURST_PX, MURMUR_PX, 60)).toBeLessThan(MURMUR_PX + 0.5)
  expect(fade(MURMUR_PX, 0, 60)).toBeLessThan(0.4)
})

it('is a straight line in silence', () => {
  const heights = wavePath(16, { loudness: 0, sag: 0, time: 1, focus: 0.5, cycles: 7 }).match(/ [\d.]+/g)!
  expect(new Set(heights)).toEqual(new Set([' 16.00']))
})
