import { expect, it } from 'vitest'
import { createAttemptLimiter, createRateLimiter, isSameSecret } from './network-guards.js'

it('compares secrets of any length', () => {
  expect(isSameSecret('abc', 'abc')).toBe(true)
  expect(isSameSecret('abc', 'abd')).toBe(false)
  expect(isSameSecret('abc', '')).toBe(false)
})

it('blocks a source after too many failures inside the window, and only it', () => {
  let time = 0
  const limiter = createAttemptLimiter(3, 1000, () => time)
  limiter.fail('a')
  limiter.fail('a')
  time = 1000
  limiter.fail('a')
  limiter.fail('a')
  expect(limiter.isBlocked('a')).toBe(false)
  limiter.fail('a')
  expect(limiter.isBlocked('a')).toBe(true)
  expect(limiter.isBlocked('b')).toBe(false)
  time = 1999
  expect(limiter.isBlocked('a')).toBe(true)
  time = 2000
  expect(limiter.isBlocked('a')).toBe(false)
})

it('lets a burst pass, and then so many per second', () => {
  let time = 0
  const take = createRateLimiter(10, () => time)
  expect(Array.from({ length: 12 }, take).filter(Boolean)).toHaveLength(10)
  time = 500
  expect(Array.from({ length: 12 }, take).filter(Boolean)).toHaveLength(5)
})
