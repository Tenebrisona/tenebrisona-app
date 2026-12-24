import type { Asset } from './types/investigation.types.js'

/** Cut points inside the original file, which is never changed. */
export type Trim = Pick<Asset, 'start_ms' | 'end_ms'>

/** Shorter clips are almost always a mistake, and cannot loop cleanly. */
export const MIN_TRIM_MS = 100
export const MAX_TRIM_MS = 24 * 60 * 60 * 1000

export function isTrimmed({ start_ms, end_ms }: Trim): boolean {
  return start_ms > 0 || end_ms !== null
}

/** A null end means the end of the file. */
export function isValidTrim({ start_ms, end_ms }: Trim): boolean {
  return start_ms >= 0 && (end_ms === null || end_ms - start_ms >= MIN_TRIM_MS)
}

/** Whether the introduction ends inside the cut, with enough left to repeat. Otherwise the whole cut repeats. */
export function isValidIntro({ start_ms, end_ms }: Trim, intro_end_ms: number): boolean {
  return intro_end_ms > start_ms && (end_ms === null || end_ms - intro_end_ms >= MIN_TRIM_MS)
}

/**
 * Cut points in seconds, inside a file of the given duration. If the file was
 * replaced by a shorter one and nothing is left to play, uses the whole file.
 */
export function resolveTrim({ start_ms, end_ms }: Trim, duration: number): { start: number; end: number } {
  const start = start_ms / 1000
  const end = end_ms === null ? duration : Math.min(end_ms / 1000, duration)
  return end > start ? { start, end } : { start: 0, end: duration }
}
