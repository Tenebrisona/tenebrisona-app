import { expect, it } from 'vitest'
import { ECLIPSE_AT, INTRO_SECONDS, introPose } from './intro-timeline'

const TIMES = Array.from({ length: INTRO_SECONDS * 20 + 1 }, (_, i) => i / 20)

it('starts in the dark and ends settled', () => {
  expect(introPose(0)).toMatchObject({ stars: 0, fall: 1, haze: 0, iris: 0, corona: 0, title: 0, dock: 0, dockItems: [0, 0, 0, 0] })
  const settled = introPose(INTRO_SECONDS)
  expect(settled).toMatchObject({
    stars: 1, fall: 0, haze: 1, epigraph: 0, lid: 1, iris: 0, corona: 1, arms: 1, shock: 1, title: 1, gleam: 1, dock: 1, dockItems: [1, 1, 1, 1]
  })
  expect(settled.gaze).toBeCloseTo(0)
  expect(introPose(INTRO_SECONDS * 10)).toEqual(settled)
})

it('never takes back what it has shown, except for the words and the eye', () => {
  for (const name of ['stars', 'haze', 'lid', 'corona', 'arms', 'shock', 'title', 'gleam', 'dock'] as const) {
    const values = TIMES.map((t) => introPose(t)[name])
    expect(values, name).toEqual([...values].sort((a, b) => a - b))
  }
})

it('closes the eye before the letters come, and hurries without it', () => {
  for (const t of TIMES.filter((t) => t >= ECLIPSE_AT)) expect(introPose(t)).toMatchObject({ iris: 0, epigraph: 0, lid: 1 })
  for (const t of TIMES.filter((t) => t <= ECLIPSE_AT)) expect(introPose(t).title).toBe(0)
})
