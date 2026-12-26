import { expect, it, vi } from 'vitest'
import { retryBriefly } from './brief-retry.js'

const busy = new Error('busy')
const isBusy = (error: unknown) => error === busy

it('waits longer each time, and stops at the first success', () => {
  const sleep = vi.fn()
  const attempt = vi.fn((isLast: boolean) => {
    if (!isLast) throw busy
    return 'open'
  })
  expect(retryBriefly(attempt, isBusy, sleep)).toBe('open')
  expect(sleep.mock.calls).toEqual([[50], [150], [350], [700], [1200]])
  sleep.mockClear()
  expect(retryBriefly(() => 'at once', isBusy, sleep)).toBe('at once')
  expect(sleep).not.toHaveBeenCalled()
})

it('gives the last failure, and does not insist with one that stays', () => {
  const sleep = vi.fn()
  expect(() => retryBriefly(() => { throw busy }, isBusy, sleep)).toThrow(busy)
  expect(sleep).toHaveBeenCalledTimes(5)
  const broken = vi.fn(() => { throw new Error('broken') })
  expect(() => retryBriefly(broken, isBusy, sleep)).toThrow('broken')
  expect(broken).toHaveBeenCalledTimes(1)
})

it('really waits', () => {
  const start = performance.now()
  let attempts = 0
  retryBriefly(() => { if (++attempts < 3) throw busy }, isBusy)
  expect(performance.now() - start).toBeGreaterThan(190)
})
