import { expect, it } from 'vitest'
import { degreePath, runePath, starPath, starTips } from './seal-geometry'

it('draws a star in one turn, or in as many as it needs', () => {
  expect(starPath(7, 3, 38).match(/M/g)).toHaveLength(1)
  expect(starPath(7, 3, 38).match(/L/g)).toHaveLength(6)
  expect(starPath(6, 2, 38).match(/M/g)).toHaveLength(2)
})

it('keeps the runes between the two circles', () => {
  const radii = [...runePath(18, 3).matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => Math.hypot(Number(x), Number(y)))
  expect(radii.length).toBeGreaterThan(80)
  expect(Math.min(...radii)).toBeGreaterThan(35)
  expect(Math.max(...radii)).toBeLessThan(43)
})

it('puts the tips on the circle, the first one at the top', () => {
  const tips = starTips(7, 33)
  expect(tips).toHaveLength(7)
  expect(tips[0][0]).toBeCloseTo(0)
  expect(tips[0][1]).toBeCloseTo(-33)
  for (const [x, y] of tips) expect(Math.hypot(x, y)).toBeCloseTo(33)
})

it('marks one degree in every few longer than the others', () => {
  const lengths = [...degreePath(60, 5, 45, 48).matchAll(/M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)/g)]
    .map(([, x1, y1, x2, y2]) => Math.hypot(Number(x2) - Number(x1), Number(y2) - Number(y1)))
  expect(lengths).toHaveLength(60)
  expect(lengths.filter((length) => length > 2)).toHaveLength(12)
})
