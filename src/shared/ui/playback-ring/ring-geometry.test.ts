import { expect, it } from 'vitest'
import { markOf, turnAt } from './ring-geometry'

it('goes from the top and clockwise, once around', () => {
  expect([0, 0.25, 0.5, 0.75, 1].map((share) => turnAt(share, 40, 40))).toEqual([0, 0.25, 0.5, 0.75, 1])
  expect([-1, 2].map((share) => turnAt(share, 40, 40))).toEqual([0, 1])
})

it('walks the same distance in the same time on every side of a wide button', () => {
  const [width, height] = [400, 40]
  /** Where the light of that angle crosses the edge. */
  const pointAt = (share: number) => {
    const angle = turnAt(share, width, height) * 2 * Math.PI
    const [x, y] = [Math.sin(angle), Math.cos(angle)]
    const reach = Math.min(width / 2 / Math.abs(x), height / 2 / Math.abs(y))
    return [x * reach, y * reach]
  }
  // 88 px of an edge of 880, from the middle of the top
  const points = [0.1, 0.2, 0.25, 0.5, 0.75, 0.9].map((share) => pointAt(share).map((value) => Math.round(value)))
  expect(points).toEqual([[88, 20], [176, 20], [200, 0], [0, -20], [-200, 0], [-88, 20]].map((point) => point.map((value) => expect.closeTo(value, 0) as number)))
})

it('moves in twelve marks when motion is reduced', () => {
  expect([0, 0.08, 0.09, 0.5, 0.99, 1].map(markOf)).toEqual([0, 0, 1 / 12, 0.5, 11 / 12, 1])
})
