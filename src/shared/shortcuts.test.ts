import { expect, it } from 'vitest'
import { SESSION_SHORTCUTS } from './shortcuts'

it('gives each key only one action', () => {
  const keys = Object.values(SESSION_SHORTCUTS).flatMap(({ keys }) => [...keys])
  expect(new Set(keys).size).toBe(keys.length)
})
