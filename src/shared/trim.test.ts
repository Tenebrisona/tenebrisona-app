import { expect, it } from 'vitest'
import { isTrimmed, isValidTrim, resolveTrim } from './trim'

it('tells a cut from the whole file', () => {
  expect(isTrimmed({ start_ms: 0, end_ms: null })).toBe(false)
  expect(isTrimmed({ start_ms: 1, end_ms: null })).toBe(true)
  expect(isTrimmed({ start_ms: 0, end_ms: 500 })).toBe(true)
})

it('requires the end to come at least 100 ms after the start', () => {
  expect(isValidTrim({ start_ms: 500, end_ms: 600 })).toBe(true)
  expect(isValidTrim({ start_ms: 500, end_ms: 599 })).toBe(false)
  expect(isValidTrim({ start_ms: 500, end_ms: null })).toBe(true)
})

it('keeps the cut inside the file', () => {
  expect(resolveTrim({ start_ms: 1500, end_ms: 4000 }, 10)).toEqual({ start: 1.5, end: 4 })
  expect(resolveTrim({ start_ms: 1500, end_ms: null }, 10)).toEqual({ start: 1.5, end: 10 })
  expect(resolveTrim({ start_ms: 1500, end_ms: 40_000 }, 10)).toEqual({ start: 1.5, end: 10 })
})

it('uses the whole file when it became shorter than the start', () => {
  expect(resolveTrim({ start_ms: 12_000, end_ms: 15_000 }, 10)).toEqual({ start: 0, end: 10 })
})
