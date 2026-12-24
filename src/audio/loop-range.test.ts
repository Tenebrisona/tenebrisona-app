import { expect, it } from 'vitest'
import { hasIntro, resolveLoop } from './loop-range'

const cut = (start_ms: number, end_ms: number | null, intro_end_ms: number | null) => ({ start_ms, end_ms, intro_end_ms })

it('goes back to the end of the introduction, from the start of the file', () => {
  expect(resolveLoop(cut(2000, 30_000, 5000), 60, true)).toEqual({ start: 2, end: 30, repeat: 5 })
  expect(resolveLoop(cut(0, null, 5000), 60, true)).toEqual({ start: 0, end: 60, repeat: 5 })
})

it.each([
  ['there is none', cut(2000, 30_000, null)],
  ['it ends before the cut', cut(2000, 30_000, 1000)],
  ['it ends with the start of the cut', cut(2000, 30_000, 2000)],
  ['too little is left to repeat', cut(2000, 30_000, 29_950)],
  ['it ends after the cut', cut(2000, 30_000, 40_000)]
])('repeats the whole cut when %s', (_, asset) => {
  expect(hasIntro(asset)).toBe(false)
  expect(resolveLoop(asset, 60, true)).toEqual({ start: 2, end: 30, repeat: 2 })
})

it('repeats the whole cut when the file is now shorter than the introduction', () => {
  expect(resolveLoop(cut(2000, null, 50_000), 40, true)).toEqual({ start: 2, end: 40, repeat: 2 })
  expect(resolveLoop(cut(2000, null, 39_900), 40, true).repeat).toBe(39.9)
  expect(resolveLoop(cut(45_000, null, 50_000), 40, true)).toEqual({ start: 0, end: 40, repeat: 0 })
})

it('has nothing to go back to in a sound that plays once', () => {
  expect(resolveLoop(cut(2000, 30_000, 5000), 60, false).repeat).toBe(2)
})
