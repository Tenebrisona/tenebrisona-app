import { expect, it } from 'vitest'
import { pluckVelocity, stepString, swing } from './string-physics'
import type { StringState } from './string-physics'

function run(start: StringState, rest: number, seconds: number, hertz: number): StringState {
  let state = start
  for (let i = 0; i < Math.round(seconds * hertz); i++) state = stepString(state, rest, 1 / hertz)
  return state
}

const plucked = { offset: 0, velocity: pluckVelocity(5) }

it('moves the same at any refresh rate', () => {
  const at60 = run(plucked, 0, 0.5, 60)
  const at144 = run(plucked, 0, 0.5, 144)
  expect(at144.offset).toBeCloseTo(at60.offset, 6)
  expect(at144.velocity).toBeCloseTo(at60.velocity, 6)
})

it('crosses the rest position, loses energy and settles', () => {
  const offsets = Array.from({ length: 60 }, (_, i) => run(plucked, 0, i / 60, 60).offset)
  expect(Math.max(...offsets)).toBeGreaterThan(3)
  expect(Math.min(...offsets)).toBeLessThan(-3)
  expect(swing(run(plucked, 0, 3, 60), 0)).toBeLessThan(0.05)
})

it('settles where it is pulled', () => {
  expect(run({ offset: 9, velocity: 0 }, -3, 4, 60).offset).toBeCloseTo(-3, 2)
})
