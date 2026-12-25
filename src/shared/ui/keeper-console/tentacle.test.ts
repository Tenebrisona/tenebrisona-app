import { expect, it, vi } from 'vitest'
import { ENTRY_SECONDS, SPINE_POINTS, Tentacle } from './tentacle'
import type { SealPlace } from './tentacle'

// The swellings come at random moments
vi.spyOn(Math, 'random').mockReturnValue(0.4)

const WIDTH = 1280
const seals = (first = 338, pitch = 203, r = 60): SealPlace[] => [0, 1, 2, 3].map((i) => ({ x: first + i * pitch, y: i % 2 ? 125 : 105, r }))
const REST = { dt: 1 / 60, isAwake: true, pulse: 0, pointer: { x: 0, y: 0 } }

function grown(places = seals(), width = WIDTH) {
  const tentacle = new Tentacle()
  tentacle.place(places, width)
  for (let t = 0; t < ENTRY_SECONDS + 0.1; t += REST.dt) tentacle.step(REST)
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
      const hold = tentacle.holds[i]
      let closest = Infinity
      for (let p = 0; p < SPINE_POINTS; p++) closest = Math.min(closest, Math.hypot(spine.x[p] - seal.x - hold.x, spine.y[p] - seal.y - hold.y) - spine.w[p])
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
  expect(tentacle.spine.beat[SPINE_POINTS - 1]).toBe(0)
  expect(before).toBeGreaterThan(40)
  live(tentacle, () => expect(tentacle.spine.beat[0]).toBeCloseTo(before, 1))
})

it('waits for its time, and then catches one seal after the other', () => {
  const tentacle = new Tentacle()
  tentacle.place(seals(), WIDTH)
  for (let i = 0; i < 100; i++) tentacle.step({ ...REST, isAwake: false })
  expect(Math.max(...tentacle.spine.x)).toBeLessThan(0)

  const catches: number[] = []
  let last = tentacle.holds.map(({ y }) => y)
  for (let t = 0; t < ENTRY_SECONDS; t += REST.dt) {
    tentacle.step(REST)
    // The jolt of a catch is far faster than the drift of a loose seal
    tentacle.holds.forEach(({ y }, i) => {
      if (Math.abs(y - last[i]) > 0.8 && !catches.includes(i)) catches.push(i)
    })
    last = tentacle.holds.map(({ y }) => y)
    expect(tentacle.spine.w[SPINE_POINTS - 1]).toBeLessThan(3)
  }
  expect(catches).toEqual([0, 1, 2, 3])
  expect(tentacle.isIn).toBe(true)
})

it('moves the seals a little, and hardly the pointed one', () => {
  const tentacle = grown()
  live(tentacle, () => {
    for (const { x, y, tilt } of tentacle.holds) {
      expect(Math.hypot(x, y)).toBeLessThan(60 * 0.14)
      expect(Math.abs(tilt)).toBeLessThan(0.12)
    }
  })
})

it('without motion, goes straight to the pointed seal and back', () => {
  const tentacle = grown()
  tentacle.point(2)
  tentacle.settle()
  expect(tentacle.lamp).toEqual({ x: tentacle.seals[2].x, y: tentacle.seals[2].y, power: 1 })
  expect(tentacle.spark.power).toBe(0)
  tentacle.step({ ...REST, dt: 0 })
  expect(tentacle.isIn).toBe(true)
  for (const { x, y, tilt } of tentacle.holds) expect(Math.abs(x) + Math.abs(y) + Math.abs(tilt)).toBe(0)
  tentacle.point(null)
  tentacle.settle()
  expect(tentacle.grip).toEqual([0, 0, 0, 0])
  expect(tentacle.lamp.power).toBe(0)
})
