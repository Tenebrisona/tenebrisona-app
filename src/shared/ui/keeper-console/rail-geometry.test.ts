import { expect, it } from 'vitest'
import { BEADS, RAIL_SAG, alongRail, beadPlaces, degreePaths, pointAt, railCurve } from './rail-geometry'

const SIZE = { pitch: 200, width: 920 }

it('passes through the seals', () => {
  const rail = railCurve(SIZE)
  const at = (seal: number) => pointAt(rail, alongRail(rail, (seal - 1.5) * SIZE.pitch))
  expect(at(0).x).toBeCloseTo(-300)
  expect(at(0).y).toBeCloseTo(0)
  expect(at(3).y).toBeCloseTo(0)
  expect(at(1).x).toBeCloseTo(-100)
  // The margin of the outer seals in the CSS: 8/9 of the sag
  expect(at(1).y).toBeCloseTo((SIZE.pitch * RAIL_SAG * 8) / 9, 0)
  expect(pointAt(rail, 1).x).toBeCloseTo(460)
})

it('has a longer mark at each seal and in the middle of two', () => {
  const { fine, long } = degreePaths(railCurve(SIZE), SIZE)
  const at = (path: string) => [...path.matchAll(/M(-?[\d.]+) /g)].map(([, x]) => Number(x))
  for (const x of [-300, -200, -100, 0, 100, 200, 300]) expect(at(long).some((mark) => Math.abs(mark - x) < 0.5), String(x)).toBe(true)
  expect(at(fine).length).toBeGreaterThan(at(long).length * 3)
})

it('slides the beads towards the seal that is pointed, without passing it or another', () => {
  expect(beadPlaces(null)).toBe(BEADS)
  for (let seal = 0; seal < 4; seal++) {
    const beads = beadPlaces(seal)
    expect(beads).toEqual([...beads].sort((a, b) => a - b))
    beads.forEach((bead, i) => {
      expect(Math.abs(bead - (seal - 1.5))).toBeLessThan(Math.abs(BEADS[i] - (seal - 1.5)))
      // The seal covers a third of the distance
      expect(Math.abs(bead - (seal - 1.5))).toBeGreaterThan(0.34)
    })
  }
})
