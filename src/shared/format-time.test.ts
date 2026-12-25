import { expect, it } from 'vitest'
import { formatDuration } from './format-time'

it.each([[0, '0:01'], [59_600, '1:00'], [185_400, '3:05'], [3_723_000, '1:02:03']])('writes the length %d as %s', (ms, text) => {
  expect(formatDuration(ms)).toBe(text)
})
