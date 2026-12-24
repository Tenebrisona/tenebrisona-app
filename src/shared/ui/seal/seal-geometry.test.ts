import { expect, it } from 'vitest'
import { runePath, starPath } from './seal-geometry'

it('draws a star in one turn, or in as many as it needs', () => {
  expect(starPath(7, 3, 38).match(/M/g)).toHaveLength(1)
  expect(starPath(7, 3, 38).match(/L/g)).toHaveLength(6)
  expect(starPath(6, 2, 38).match(/M/g)).toHaveLength(2)
})

it('keeps the runes between the two circles', () => {
  const radii = [...runePath(24, 3).matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => Math.hypot(Number(x), Number(y)))
  expect(radii.length).toBeGreaterThan(80)
  expect(Math.min(...radii)).toBeGreaterThan(39)
  expect(Math.max(...radii)).toBeLessThan(46)
})
