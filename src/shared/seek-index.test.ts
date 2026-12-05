import { describe, expect, it } from 'vitest'
import { decodeSeekIndex, encodeSeekIndex, MAX_SEEK_INDEX_BYTES, MAX_SEEK_POINTS } from './seek-index'
import type { SeekIndex } from './seek-index'

const STAMP = { fileSize: 200_000_000, mtimeMs: 1_766_000_000_123.456 }
const indexOf = (count: number): SeekIndex => ({
  duration: count, sampleRate: 44_100, startTime: -1105 / 44_100, frameHeader: [255, 251, 144, 0, 1, 2, 3],
  points: Array.from({ length: count }, (_, i) => ({ offset: 417 + i * 16_000, samples: i * 1152 * 39 }))
})

describe('seek index', () => {
  it('comes back exactly as it was', () => {
    const index = indexOf(600)
    expect(decodeSeekIndex(encodeSeekIndex(STAMP, index)!)).toEqual({ stamp: STAMP, index })
  })

  it('stays within 32 KB for three hours, with points that are still exact', () => {
    const index = indexOf(10_800)
    const bytes = encodeSeekIndex(STAMP, index)!
    expect(bytes.byteLength).toBeLessThanOrEqual(MAX_SEEK_INDEX_BYTES)
    const { points } = decodeSeekIndex(bytes)!.index!
    expect(points.length).toBeLessThanOrEqual(MAX_SEEK_POINTS)
    expect(points).toEqual(index.points.filter((_, i) => i % 3 === 0))
  })

  it('may only say which file is there', () => {
    expect(decodeSeekIndex(encodeSeekIndex(STAMP, null)!)).toEqual({ stamp: STAMP, index: null })
  })

  it('refuses bytes that are not a table, or that point outside the file', () => {
    const good = encodeSeekIndex(STAMP, indexOf(10))!
    const broken = (change: (view: DataView) => void) => {
      const bytes = good.slice(0)
      change(new DataView(bytes))
      return decodeSeekIndex(bytes)
    }
    expect(decodeSeekIndex(new ArrayBuffer(0))).toBeNull()
    expect(decodeSeekIndex(good.slice(0, -1))).toBeNull()
    expect(broken((view) => view.setUint32(0, 1))).toBeNull()
    expect(broken((view) => view.setUint32(4, 99, true))).toBeNull()
    expect(broken((view) => view.setUint32(44, 4_000_000, true))).toBeNull()
    expect(broken((view) => view.setFloat64(24, NaN, true))).toBeNull()
    expect(broken((view) => view.setUint32(64 + 8, 0, true))).toBeNull()
    expect(broken((view) => view.setUint32(64 + 8, 0xffffffff, true))).toBeNull()
  })
})
