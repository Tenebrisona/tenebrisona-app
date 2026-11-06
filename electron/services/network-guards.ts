import { createHash, timingSafeEqual } from 'node:crypto'

const digest = (text: string) => createHash('sha256').update(text).digest()

/** Takes the same time wherever the two differ, and whatever their lengths are. */
export const isSameSecret = (a: string, b: string): boolean => timingSafeEqual(digest(a), digest(b))

export interface AttemptLimiter {
  isBlocked: (source: string) => boolean
  fail: (source: string) => void
}

/** After `max` failures of one source inside the window, it stays blocked for the length of another window. */
export function createAttemptLimiter(max: number, windowMs: number, now: () => number = Date.now): AttemptLimiter {
  const failures = new Map<string, number[]>()
  const blockedUntil = new Map<string, number>()
  const forgetOld = () => {
    for (const [source, times] of failures) if (now() - times[times.length - 1] >= windowMs) failures.delete(source)
    for (const [source, until] of blockedUntil) if (now() >= until) blockedUntil.delete(source)
  }
  return {
    isBlocked: (source) => now() < (blockedUntil.get(source) ?? 0),
    fail: (source) => {
      forgetOld()
      const recent = [...(failures.get(source) ?? []).filter((time) => now() - time < windowMs), now()]
      if (recent.length < max) {
        failures.set(source, recent)
        return
      }
      failures.delete(source)
      blockedUntil.set(source, now() + windowMs)
    }
  }
}

/** Says whether one more fits, up to `perSecond` of them. A short burst of the same size is fine. */
export function createRateLimiter(perSecond: number, now: () => number = Date.now): () => boolean {
  let left = perSecond
  let last = now()
  return () => {
    const time = now()
    left = Math.min(perSecond, left + ((time - last) / 1000) * perSecond)
    last = time
    if (left < 1) return false
    left--
    return true
  }
}
