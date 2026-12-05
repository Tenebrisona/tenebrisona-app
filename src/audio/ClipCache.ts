import type { Trim } from '../shared/trim'
import type { Asset } from '../shared/types/investigation.types'

/** 256 MB, enough for about 11 minutes of 48 kHz stereo. */
export const MAX_CACHE_BYTES = 256 * 1024 * 1024

const BYTES_PER_SAMPLE = 4

/** The introduction only changes the clip of a loop. */
type Cut = Trim & Partial<Pick<Asset, 'intro_end_ms'>>

interface CachedClip {
  cut: Cut
  buffer: AudioBuffer
}

const sizeOf = ({ length, numberOfChannels }: AudioBuffer) => length * numberOfChannels * BYTES_PER_SAMPLE
const isSameCut = (a: Cut, b: Cut) => a.start_ms === b.start_ms && a.end_ms === b.end_ms && a.intro_end_ms === b.intro_end_ms

/** Decoded effects, by asset id, up to a fixed amount of memory. The least recently used leave first. */
export class ClipCache {
  private readonly clips = new Map<number, CachedClip>()
  private readonly maxBytes: number
  private usedBytes = 0

  constructor(maxBytes = MAX_CACHE_BYTES) {
    this.maxBytes = maxBytes
  }

  get(id: number, cut: Cut): AudioBuffer | null {
    const clip = this.clips.get(id)
    if (!clip || !isSameCut(clip.cut, cut)) return null
    // Map order is use order
    this.clips.delete(id)
    this.clips.set(id, clip)
    return clip.buffer
  }

  set(id: number, { start_ms, end_ms, intro_end_ms }: Cut, buffer: AudioBuffer): void {
    this.delete(id)
    const size = sizeOf(buffer)
    if (size > this.maxBytes) return
    for (const oldest of this.clips.keys()) {
      if (this.usedBytes + size <= this.maxBytes) break
      this.delete(oldest)
    }
    this.clips.set(id, { cut: { start_ms, end_ms, intro_end_ms }, buffer })
    this.usedBytes += size
  }

  /** True when a buffer of this size would push nothing out. */
  hasRoomFor(buffer: AudioBuffer): boolean {
    return this.usedBytes + sizeOf(buffer) <= this.maxBytes
  }

  delete(id: number): void {
    const clip = this.clips.get(id)
    if (!clip) return
    this.clips.delete(id)
    this.usedBytes -= sizeOf(clip.buffer)
  }

  get bytes(): number {
    return this.usedBytes
  }
}
