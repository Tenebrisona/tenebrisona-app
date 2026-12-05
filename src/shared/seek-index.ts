/**
 * The table that lets a long MP3 or AAC start at any point without being read again: where a frame begins in
 * the file, every few seconds. It is a file of its own, beside the database, and the sound is never changed.
 */

/** The file that a table was made from. When either changes, the table is about another file. */
export interface FileStamp {
  fileSize: number
  mtimeMs: number
}

export interface SeekIndex {
  duration: number
  sampleRate: number
  /** The first bytes of the first frame, which say how to decode all of them. */
  frameHeader: readonly number[]
  /** Seconds of the first frame: before 0 when the encoder added silence. */
  startTime: number
  /** In order. The offset is in bytes, and the samples count from the first frame, so that no point is rounded. */
  points: readonly { offset: number; samples: number }[]
}

const MAGIC = 0x58444e54 // "TNDX"
const VERSION = 1
const HEADER_BYTES = 64
export const FRAME_HEADER_BYTES = 7
const POINT_BYTES = 8
/** 32 KB, however long the sound is: three hours have a point every 2.7 seconds. */
export const MAX_SEEK_POINTS = 4096
export const MAX_SEEK_INDEX_BYTES = HEADER_BYTES + MAX_SEEK_POINTS * POINT_BYTES
const MAX_UINT32 = 0xffffffff
/** A longer sound than this is a mistake of who made the table. */
const MAX_SECONDS = 1_000_000

/** Without an index, it only says which file is there now. Null when the points do not fit, which no real file reaches. */
export function encodeSeekIndex({ fileSize, mtimeMs }: FileStamp, index: SeekIndex | null): ArrayBuffer | null {
  const all = index?.points ?? []
  const step = Math.ceil(all.length / MAX_SEEK_POINTS)
  const points = all.filter((_, i) => i % step === 0)
  const bytes = new ArrayBuffer(HEADER_BYTES + points.length * POINT_BYTES)
  const view = new DataView(bytes)
  view.setUint32(0, MAGIC, true)
  view.setUint32(4, VERSION, true)
  view.setFloat64(8, fileSize, true)
  view.setFloat64(16, mtimeMs, true)
  view.setFloat64(24, index?.duration ?? 0, true)
  view.setFloat64(32, index?.startTime ?? 0, true)
  view.setUint32(40, index?.sampleRate ?? 0, true)
  view.setUint32(44, points.length, true)
  new Uint8Array(bytes).set(index?.frameHeader.slice(0, FRAME_HEADER_BYTES) ?? [], 48)
  let before = { offset: 0, samples: 0 }
  for (const [i, point] of points.entries()) {
    const offset = point.offset - before.offset
    const samples = point.samples - before.samples
    if (offset > MAX_UINT32 || samples > MAX_UINT32) return null
    view.setUint32(HEADER_BYTES + i * POINT_BYTES, offset, true)
    view.setUint32(HEADER_BYTES + i * POINT_BYTES + 4, samples, true)
    before = point
  }
  return bytes
}

/** `index` is null when the bytes only say which file is there. All of it is null when they are not a table that makes sense. */
export function decodeSeekIndex(bytes: ArrayBuffer): { stamp: FileStamp; index: SeekIndex | null } | null {
  if (bytes.byteLength < HEADER_BYTES || bytes.byteLength > MAX_SEEK_INDEX_BYTES) return null
  const view = new DataView(bytes)
  const count = view.getUint32(44, true)
  if (view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== VERSION || bytes.byteLength !== HEADER_BYTES + count * POINT_BYTES) return null
  const stamp = { fileSize: view.getFloat64(8, true), mtimeMs: view.getFloat64(16, true) }
  if (!Number.isSafeInteger(stamp.fileSize) || stamp.fileSize < 0 || !Number.isFinite(stamp.mtimeMs)) return null
  if (count === 0) return { stamp, index: null }

  const duration = view.getFloat64(24, true)
  const startTime = view.getFloat64(32, true)
  const sampleRate = view.getUint32(40, true)
  if (!(duration > 0 && duration < MAX_SECONDS) || !(startTime <= 0 && startTime > -1) || sampleRate < 1000 || sampleRate > 400_000) return null
  const points: { offset: number; samples: number }[] = []
  let [offset, samples] = [0, 0]
  for (let at = HEADER_BYTES; at < bytes.byteLength; at += POINT_BYTES) {
    const [bytesAhead, samplesAhead] = [view.getUint32(at, true), view.getUint32(at + 4, true)]
    const isFirst = points.length === 0
    if (isFirst ? samplesAhead !== 0 : bytesAhead === 0 || samplesAhead === 0) return null
    offset += bytesAhead
    samples += samplesAhead
    if (offset >= stamp.fileSize) return null
    points.push({ offset, samples })
  }
  return { stamp, index: { duration, startTime, sampleRate, frameHeader: [...new Uint8Array(bytes, 48, FRAME_HEADER_BYTES)], points } }
}
