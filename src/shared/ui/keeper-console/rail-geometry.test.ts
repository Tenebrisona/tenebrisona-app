import { expect, it } from 'vitest'
import { BEADS, RAIL_SAG, alongRest, beadPlaces, curveAt, degreePaths, linePath, pointAt, restCurve } from './rail-geometry'

const SIZE = { pitch: 200, width: 920 }
const RING = { y: -300, radius: 190 }

it('passes through the seals when it is in its place', () => {
  const rest = restCurve(SIZE)
  const at = (seal: number) => pointAt(rest, alongRest(SIZE, seal - 1.5))
  expect(at(0).x).toBeCloseTo(-300)
  expect(at(0).y).toBeCloseTo(0)
  expect(at(3).y).toBeCloseTo(0)
  expect(at(1).x).toBeCloseTo(-100)
  // The margin of the outer seals in the CSS: 8/9 of the sag
  expect(at(1).y).toBeCloseTo((SIZE.pitch * RAIL_SAG * 8) / 9, 0)
  expect(pointAt(rest, 1).x).toBeCloseTo(460)
})

it('starts as a whole ring around the eclipse, and ends in its place', () => {
  const ring = curveAt(SIZE, RING, 0)
  for (const at of [-1, -0.5, 0, 0.3, 1]) {
    const { x, y } = pointAt(ring, at)
    expect(Math.hypot(x, y - RING.y)).toBeCloseTo(RING.radius)
  }
  expect(pointAt(ring, -1).x).toBeCloseTo(pointAt(ring, 1).x)
  const rail = curveAt(SIZE, RING, 1)
  for (const at of [-1, 0, 0.7]) expect(pointAt(rail, at).y).toBeCloseTo(pointAt(restCurve(SIZE), at).y)
})

it('only comes down while it unrolls, and never folds', () => {
  const steps = Array.from({ length: 21 }, (_, i) => curveAt(SIZE, RING, i / 20))
  const bottoms = steps.map(({ bottom }) => bottom)
  expect(bottoms).toEqual([...bottoms].sort((a, b) => a - b))
  for (const { turn } of steps) expect(turn).toBeLessThanOrEqual(Math.PI * 2)
})

it('draws nothing before it starts, and the marks follow the line', () => {
  const ring = curveAt(SIZE, RING, 0)
  expect(linePath(ring, 0)).toBe('')
  expect(degreePaths(ring, SIZE, 0)).toEqual({ fine: '', long: '' })
  const marks = (share: number) => degreePaths(ring, SIZE, share).fine.split('M').length
  expect(marks(0.5)).toBeGreaterThan(marks(0.2))
  expect(marks(1)).toBeGreaterThan(marks(0.5))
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
