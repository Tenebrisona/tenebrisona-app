import { expect, it } from 'vitest'
import { LINES, SEALS, STARS, STAR_GAP, linePath, skyAt } from './constellation'

const TIMES = Array.from({ length: 1200 }, (_, i) => i / 20)
const endsOf = (path: string) => path.slice(1).split('L').map((end) => end.split(' ').map(Number))

it('keeps every line away from every star, wherever they drift', () => {
  for (const time of TIMES) {
    const sky = skyAt(time)
    for (const line of LINES) {
      const [[ax, ay], [bx, by]] = endsOf(linePath(sky, line))
      sky.stars.forEach(({ x, y }, i) => {
        const f = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)))
        expect(Math.hypot(ax + (bx - ax) * f - x, ay + (by - ay) * f - y)).toBeGreaterThan(STAR_GAP * STARS[i].size - 0.05)
      })
    }
  }
})

it('moves without jumps, and only near its places', () => {
  let before = skyAt(0)
  for (const time of TIMES.slice(1)) {
    const sky = skyAt(time)
    sky.stars.forEach(({ x, y }, i) => {
      expect(Math.hypot(x - STARS[i].x, y - STARS[i].y)).toBeLessThan(5)
      expect(Math.hypot(x - before.stars[i].x, y - before.stars[i].y)).toBeLessThan(0.3)
      expect(sky.flares[i] - before.flares[i]).toBeGreaterThan(-0.5)
    })
    // Where it jumps back to the start it cannot be seen
    if (Math.hypot(sky.spark.x - before.spark.x, sky.spark.y - before.spark.y) > 5) expect(sky.spark.power * before.spark.power).toBe(0)
    before = sky
  }
})

it('sends a light through all the stars, one after the other, and rests', () => {
  const peaks = STARS.map((_, i) => TIMES.filter((time) => time < 10.2).reduce((best, time) => (skyAt(time).flares[i] > skyAt(best).flares[i] ? time : best), 0))
  expect(peaks).toEqual([...peaks].sort((a, b) => a - b))
  STARS.forEach((_, i) => expect(skyAt(peaks[i]).flares[i]).toBeGreaterThan(0.8))
  expect(skyAt(1)).toMatchObject({ flares: STARS.map(() => 0), spark: { power: 0 } })
  expect(SEALS).toHaveLength(4)
})
