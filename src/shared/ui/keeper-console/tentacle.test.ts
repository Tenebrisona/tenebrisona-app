import { expect, it } from 'vitest'
import { SPINE_POINTS, Tentacle } from './tentacle'
import type { SealPlace } from './tentacle'

const WIDTH = 1280
const seals = (first = 338, pitch = 203, r = 60): SealPlace[] => [0, 1, 2, 3].map((i) => ({ x: first + i * pitch, y: i % 2 ? 125 : 105, r }))
const REST = { dt: 1 / 60, reach: 1, pulse: 0, pointer: { x: 0, y: 0 } }

function grown(places = seals(), width = WIDTH) {
  const tentacle = new Tentacle()
  tentacle.place(places, width)
  tentacle.step({ ...REST, dt: 0 })
  return tentacle
}

/** Calls back at some moments of a long while, with the pointer and the music at their most. */
function live(tentacle: Tentacle, check: () => void) {
  for (let frame = 0; frame < 60 * 40; frame++) {
    tentacle.point(frame % 600 < 300 ? Math.floor(frame / 600) : null)
    tentacle.step({ ...REST, pulse: (frame % 30) / 30, pointer: { x: frame % 200 < 100 ? 1 : -1, y: 1 } })
    if (frame % 20 === 0) check()
  }
}

it('never covers the icon of a seal it passes in front of', () => {
  const tentacle = grown()
  live(tentacle, () => {
    const { spine } = tentacle
    for (const i of [0, 2]) {
      const seal = tentacle.seals[i]
      let closest = Infinity
      for (let p = 0; p < SPINE_POINTS; p++) closest = Math.min(closest, Math.hypot(spine.x[p] - seal.x, spine.y[p] - seal.y) - spine.w[p])
      expect(closest / seal.r).toBeGreaterThan(0.6)
      expect(closest / seal.r, 'and it still holds the seal').toBeLessThan(1)
    }
  })
})

it('comes from outside of the window, and its curl fits in it', () => {
  for (const [places, width] of [[seals(), WIDTH], [seals(105, 196, 50), 800]] as const) {
    const tentacle = grown(places, width)
    live(tentacle, () => {
      const { x, w } = tentacle.spine
      expect(x[0] + w[0]).toBeLessThan(0)
      expect(Math.max(...x.map((value, i) => value + w[i]))).toBeLessThan(width)
    })
  }
})

it('keeps its suckers in place on the skin while it moves', () => {
  const tentacle = grown()
  const before = tentacle.spine.beat[0]
  live(tentacle, () => expect(tentacle.spine.beat[0]).toBeCloseTo(before, 1))
})

it('comes in with the thin end first', () => {
  const tentacle = grown()
  const ends = [0.2, 0.5, 0.8, 1].map((reach) => {
    tentacle.step({ ...REST, dt: 0, reach })
    const { x, w } = tentacle.spine
    expect(w[SPINE_POINTS - 1]).toBeLessThan(3)
    return x[SPINE_POINTS - 1]
  })
  expect(ends.slice(0, 3)).toEqual([...ends.slice(0, 3)].sort((a, b) => a - b))
})

it('without motion, goes straight to the pointed seal and back', () => {
  const tentacle = grown()
  tentacle.point(2)
  tentacle.settle()
  expect(tentacle.lamp).toEqual({ x: tentacle.seals[2].x, y: tentacle.seals[2].y, power: 1 })
  expect(tentacle.spark.power).toBe(0)
  tentacle.point(null)
  tentacle.settle()
  expect(tentacle.grip).toEqual([0, 0, 0, 0])
  expect(tentacle.lamp.power).toBe(0)
})
