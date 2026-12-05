/** Random access to the bytes of a file, without ever holding all of it. */
export interface ByteSource {
  size: number
  /** Bytes [start, end). */
  read(start: number, end: number): Promise<Uint8Array>
}

/** Read from the file at a time, once the reading goes on in order. */
export const WINDOW = 4 * 1024 * 1024
/** Read after a jump, which may only want a few bytes. It doubles from there. */
const FIRST_WINDOW = 64 * 1024

export class Reader {
  private readonly source: ByteSource
  private window: Uint8Array = new Uint8Array(0)
  private windowStart = 0
  private ahead = FIRST_WINDOW
  /** Furthest byte read so far, for the progress. */
  reached = 0

  constructor(source: ByteSource) {
    this.source = source
  }

  get size(): number {
    return this.source.size
  }

  /** Up to `length` bytes at `offset`; fewer at the end of the file. The result stays valid. */
  async bytes(offset: number, length: number): Promise<Uint8Array> {
    const end = Math.min(offset + length, this.size)
    if (offset >= end) return new Uint8Array(0)
    if (offset < this.windowStart || end > this.windowStart + this.window.length) {
      const isNext = offset >= this.windowStart && offset <= this.windowStart + this.window.length
      this.ahead = isNext ? Math.min(WINDOW, this.ahead * 2) : FIRST_WINDOW
      this.window = await this.source.read(offset, Math.min(this.size, offset + Math.max(length, this.ahead)))
      this.windowStart = offset
    }
    this.reached = Math.max(this.reached, end)
    return this.window.subarray(offset - this.windowStart, end - this.windowStart)
  }
}

export const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

export const ascii = (bytes: Uint8Array, start = 0, length = 4) =>
  String.fromCharCode(...bytes.subarray(start, start + length))
