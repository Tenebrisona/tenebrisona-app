import { expect, it } from 'vitest'
import { MIN_QUALITY, createDrawQuality } from './draw-quality'

function run(intervals: number[]) {
  const watch = createDrawQuality()
  let now = 5000
  let quality = watch(now, now)
  for (const interval of intervals) quality = watch((now += interval), now)
  return quality
}
const frames = (count: number, ms: number) => Array.from({ length: count }, () => ms)

it('keeps the whole picture on a fast computer, with a long frame or a pause in the middle', () => {
  expect(run(frames(600, 16.7))).toBe(1)
  expect(run([...frames(30, 16.7), 900, ...frames(60, 16.7), 60_000, ...frames(60, 16.7)])).toBe(1)
})

it('draws it smaller on a slow one, in steps, down to a limit', () => {
  const once = run(frames(34, 33))
  expect(once).toBeCloseTo(0.71, 1)
  expect(run(frames(68, 33))).toBeLessThan(once)
  expect(run(frames(40, 400))).toBe(MIN_QUALITY)
})

it('takes frames of seconds, one after the other, for a slow computer and not for a hidden window', () => {
  expect(run(frames(3, 2300))).toBe(MIN_QUALITY)
  expect(run([...frames(2, 2300), 16.7, ...frames(2, 2300)])).toBe(1)
})

it('takes nothing from a scene that stopped and is drawn again as the window changes size', () => {
  const watch = createDrawQuality()
  watch(5000, 1)
  for (let now = 10_000; now < 60_000; now += 5000) expect(watch(now, 1)).toBe(1)
})
