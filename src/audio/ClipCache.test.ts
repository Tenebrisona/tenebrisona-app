import { describe, expect, it } from 'vitest'
import { ClipCache, MAX_CACHE_BYTES } from './ClipCache'

const WHOLE = { start_ms: 0, end_ms: null }
const buffer = (length: number, numberOfChannels = 1) => ({ length, numberOfChannels }) as AudioBuffer

describe('ClipCache', () => {
  it('returns the clip only for the same cut', () => {
    const cache = new ClipCache()
    const clip = buffer(10)
    cache.set(1, WHOLE, clip)
    expect(cache.get(1, WHOLE)).toBe(clip)
    expect(cache.get(1, { start_ms: 100, end_ms: null })).toBeNull()
    expect(cache.get(2, WHOLE)).toBeNull()
  })

  it('never goes over the limit, and drops the least recently used first', () => {
    const cache = new ClipCache(400) // 100 samples
    for (const id of [1, 2]) cache.set(id, WHOLE, buffer(40))
    cache.get(1, WHOLE)
    cache.set(3, WHOLE, buffer(20, 2))
    expect(cache.bytes).toBe(320)
    expect([1, 2, 3].map((id) => cache.get(id, WHOLE) !== null)).toEqual([true, false, true])
  })

  it('does not keep, or make room for, a clip that is too big', () => {
    const cache = new ClipCache(400)
    cache.set(1, WHOLE, buffer(50))
    cache.set(2, WHOLE, buffer(101))
    expect(cache.get(2, WHOLE)).toBeNull()
    expect(cache.get(1, WHOLE)).not.toBeNull()
  })

  it('counts a replaced or deleted clip once', () => {
    const cache = new ClipCache(400)
    cache.set(1, WHOLE, buffer(50))
    cache.set(1, WHOLE, buffer(30))
    expect(cache.bytes).toBe(120)
    expect(cache.hasRoomFor(buffer(70))).toBe(true)
    expect(cache.hasRoomFor(buffer(71))).toBe(false)
    cache.delete(1)
    cache.delete(1)
    expect(cache.bytes).toBe(0)
  })

  it('holds the longest effect allowed, in 48 kHz stereo', () => {
    expect(600 * 48_000 * 2 * 4).toBeLessThanOrEqual(MAX_CACHE_BYTES)
  })
})
