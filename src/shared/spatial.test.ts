import { describe, expect, it } from 'vitest'
import { BOUT_SPATIAL_PATHS, boutMotion, boutSpatialPath } from './psychological'
import {
  cycleSeconds, drawMotion, MOVING_PATHS, sampleTrajectory, shotTrajectory, SPATIAL_DISTANCE, SPATIAL_PATHS, SPATIAL_RANGES, TRAJECTORY_POINTS, trajectorySide
} from './spatial'
import type { MovingPath, TrajectoryOptions, TrajectoryPoint } from './spatial'
import { BOUT_KINDS } from './types/sanity.types'

const NORMAL: TrajectoryOptions = { depth: 0.7, speed: 1, side: -1 }
const way = (path: MovingPath, options: Partial<TrajectoryOptions> = {}) => shotTrajectory(path, { ...NORMAL, ...options })
const distance = ({ x, y, z }: TrajectoryPoint) => Math.hypot(x, y, z)
const first = <T>(list: readonly T[]) => list[0]
const last = <T>(list: readonly T[]) => list[list.length - 1]
const isRising = (values: number[]) => values.every((value, i) => i === 0 || value >= values[i - 1] - 1e-9)
const { min: slowest, max: fastest } = SPATIAL_RANGES.spatial_speed

describe('the ways around the head', () => {
  it('crosses behind the nape, from the side that was asked to the other', () => {
    for (const side of [-1, 1] as const) {
      const points = way('pass_behind', { side })
      expect(points.every(({ y, z }) => y === 0 && z > 0)).toBe(true)
      expect(first(points).x * side).toBeGreaterThan(2)
      expect(last(points).x * side).toBeLessThan(-2)
      expect(isRising(points.map(({ x }) => -side * x))).toBe(true)
    }
    // Closest in the middle
    const middle = sampleTrajectory('pass_behind', 0.5, NORMAL)
    expect(middle.x).toBeCloseTo(0)
    expect(distance(middle)).toBeLessThan(0.7)
  })

  it('passes behind the nape at any speed, and comes back when it is fast', () => {
    for (const speed of [slowest, 0.5]) {
      const xs = way('pass_behind', { speed }).map(({ x }) => x)
      expect(first(xs)).toBeLessThan(0)
      expect(last(xs)).toBeCloseTo(-first(xs))
    }
    const xs = way('pass_behind', { speed: 2 }).map(({ x }) => x)
    expect(last(xs)).toBeCloseTo(first(xs))
    expect(Math.max(...xs)).toBeGreaterThan(2)
  })

  it('goes all around: one ear, the nape, the other ear and the front', () => {
    const at = (turn: number) => sampleTrajectory('orbit', turn, NORMAL)
    expect(at(0).x).toBeLessThan(-1)
    expect(at(0).z).toBeCloseTo(0)
    expect(at(0.25).z).toBeGreaterThan(1)
    expect(at(0.25).x).toBeCloseTo(0)
    expect(at(0.5).x).toBeGreaterThan(1)
    expect(at(0.75).z).toBeLessThan(-1)
    expect(at(1).x).toBeCloseTo(at(0).x)
    // The speed of a shot is its number of turns
    expect(sampleTrajectory('orbit', 0.5, { ...NORMAL, speed: 0.5 }).z).toBeCloseTo(at(0.25).z)
  })

  it('closes in from far behind to one ear, and the air opens on the way', () => {
    for (const side of [-1, 1] as const) {
      const points = way('stalk_nape', { side })
      expect(points.every(({ z }) => z > 0)).toBe(true)
      expect(first(points)).toMatchObject({ x: expect.closeTo(0), y: 0, z: expect.closeTo(4.5, 0) })
      expect(distance(last(points))).toBeCloseTo(0.35, 1)
      expect(last(points).x * side).toBeGreaterThan(0.25)
      expect(isRising(points.map((point) => -distance(point)))).toBe(true)
      expect(isRising(points.map(({ airCutoffHz }) => airCutoffHz))).toBe(true)
      expect(first(points).airCutoffHz).toBeLessThan(6000)
      expect(last(points).airCutoffHz).toBe(20_000)
    }
  })

  it('runs away to the dark, ahead of who listens, and the air closes', () => {
    const points = way('retreat')
    expect(distance(first(points))).toBeLessThan(0.6)
    expect(distance(last(points))).toBeGreaterThan(4)
    expect(isRising(points.map(distance))).toBe(true)
    expect(isRising(points.map(({ airCutoffHz }) => -airCutoffHz))).toBe(true)
    // Half of the way is over in less than half of the time
    expect(distance(sampleTrajectory('retreat', 0.4, NORMAL))).toBeGreaterThan(Math.sqrt(distance(first(points)) * distance(last(points))))
  })

  it('arrives at the end of the way at any speed', () => {
    for (const path of ['stalk_nape', 'retreat'] as const) {
      const end = distance(last(way(path)))
      for (const speed of [slowest, 2, fastest]) expect(distance(last(way(path, { speed }))), `${path} ${speed}`).toBeCloseTo(end)
    }
  })

  it('crosses over the head', () => {
    const points = way('overhead')
    expect(points.every(({ y }) => y === 2)).toBe(true)
    expect(first(points).x * last(points).x).toBeLessThan(0)
    expect(first(points).z * last(points).z).toBeLessThan(0)
  })

  it('leaps between high corners, and waits in each one', () => {
    const points = way('corners')
    expect(points.every(({ y }) => y > 0)).toBe(true)
    expect(points.some(({ x, z }) => x < -1 && z > 1)).toBe(true)
    expect(points.some(({ x, z }) => x > 1 && z < -1)).toBe(true)
    const still = points.filter((point, i) => i > 0 && distance({ ...point, x: point.x - points[i - 1].x, y: 0, z: point.z - points[i - 1].z }) < 1e-9)
    expect(still.length).toBeGreaterThan(5)
    // Two ways to begin, both on the same side
    const [one, other] = [0.1, 0.9].map((seed) => first(way('corners', { seed })))
    expect(one.x).toBe(other.x)
    expect(one.z).toBe(-other.z)
  })
})

describe('any way', () => {
  const speeds = [slowest, 1, fastest]
  const all = MOVING_PATHS.flatMap((path) => [0, 0.7, 1].flatMap((depth) => [false, true].flatMap((isLoop) =>
    speeds.map((speed) => ({ name: `${path} ${depth} ${isLoop} ${speed}`, points: way(path, { depth, isLoop, speed }) })))))

  it('has numbers that a panner takes, and never reaches the middle of the head', () => {
    for (const { name, points } of all) {
      expect(points, name).toHaveLength(TRAJECTORY_POINTS)
      for (const point of points) {
        expect(Object.values(point).every(Number.isFinite), name).toBe(true)
        expect(distance(point), name).toBeGreaterThan(0.1)
        expect(distance(point), name).toBeLessThan(SPATIAL_DISTANCE.maxDistance)
        expect(point.airCutoffHz).toBeGreaterThanOrEqual(1000)
        expect(point.airCutoffHz).toBeLessThanOrEqual(20_000)
      }
    }
  })

  it('stays between a little over the sound and 8 dB under it', () => {
    const { refDistance, rolloffFactor } = SPATIAL_DISTANCE
    for (const { name, points } of all) {
      for (const point of points) {
        const level = point.gainCompensation / (1 + rolloffFactor * (Math.max(refDistance, distance(point)) - refDistance))
        expect(level, name).toBeLessThanOrEqual(1.25)
        expect(level, name).toBeGreaterThan(0.4)
      }
    }
  })

  it('meets its beginning in a loop', () => {
    for (const path of MOVING_PATHS) {
      const [start, end] = [0, 1].map((progress) => sampleTrajectory(path, progress, { ...NORMAL, isLoop: true }))
      for (const axis of ['x', 'y', 'z'] as const) expect(start[axis], path).toBeCloseTo(end[axis])
      expect(cycleSeconds(path, 2)).toBe(cycleSeconds(path, 1) / 2)
    }
  })

  it('takes what is out of range as the nearest that is not', () => {
    expect(sampleTrajectory('orbit', 7, { ...NORMAL, depth: 3 })).toEqual(sampleTrajectory('orbit', 1, { ...NORMAL, depth: 1 }))
  })
})

it('comes from the side of the sound or, in the center, from the one that was drawn', () => {
  expect(trajectorySide(-0.3, 1).side).toBe(-1)
  expect(trajectorySide(0.3, -1).side).toBe(1)
  expect(trajectorySide(0, -0.2)).toEqual({ side: -1, seed: 0.2 })
  expect(trajectorySide(0, 0.2)).toEqual({ side: 1, seed: 0.2 })
})

it('draws a way for a sound of a room, within the ranges', () => {
  expect(new Set([0, 0.2, 0.4, 0.6, 0.7, 0.999].map((value) => drawMotion(() => value).spatial_path)).size).toBe(6)
  for (const value of [0, 1]) {
    const { spatial_path, spatial_depth, spatial_speed } = drawMotion(() => value)
    expect(SPATIAL_PATHS).toContain(spatial_path)
    expect(spatial_depth).toBeLessThanOrEqual(1)
    expect(spatial_speed).toBeGreaterThanOrEqual(slowest)
  }
})

it('gives each bout its own way, unless the Keeper chose another', () => {
  expect(['paranoia', 'hysteria', 'mania', 'phobia', 'violence', 'flee'].map((kind) => boutSpatialPath(kind as 'paranoia', 'auto')))
    .toEqual(['pass_behind', 'orbit', 'orbit', 'stalk_nape', 'stalk_nape', 'retreat'])
  for (const kind of BOUT_KINDS) {
    for (const path of BOUT_SPATIAL_PATHS) if (path !== 'auto') expect(boutMotion(kind, path)).toEqual({ spatial_path: path, spatial_depth: 0.7, spatial_speed: 1 })
  }
})
