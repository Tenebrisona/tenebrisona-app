import { expect, it } from 'vitest'
import { INTRO_SECONDS, introPose } from './intro-timeline'

it('starts in the dark and ends settled', () => {
  expect(introPose(0)).toMatchObject({ ink: 0, turbulence: 1, title: 0, dock: 0, dockItems: [0, 0, 0] })
  const settled = { ink: 1, turbulence: 0, zoom: 1, title: 1, gleam: 1, dock: 1, dockItems: [1, 1, 1] }
  expect(introPose(INTRO_SECONDS)).toEqual(settled)
  expect(introPose(INTRO_SECONDS * 10)).toEqual(settled)
})

it('never moves backwards', () => {
  let previous = introPose(0)
  for (let t = 0; t <= INTRO_SECONDS; t += 0.05) {
    const pose = introPose(t)
    expect(pose.ink).toBeGreaterThanOrEqual(previous.ink)
    expect(pose.title).toBeGreaterThanOrEqual(previous.title)
    expect(pose.turbulence).toBeLessThanOrEqual(previous.turbulence)
    previous = pose
  }
})
