import { open } from 'node:fs/promises'

/**
 * How the audio formats keep what is written about them. It only reads, and a file that lies about itself ends
 * the reading with MalformedFile: what was found before is still good.
 */

/** An image in base64 takes a third more, and may come after another one. */
const MAX_READ_BYTES = 32 * 1024 * 1024
const MAX_READS = 10_000

export interface ByteSource {
  size: number
  /** Asking for what is not there is an error: a declared size is never trusted. */
  read(at: number, length: number): Promise<Buffer>
}

/** The file is not what it says it is. An error of the disk is another thing. */
export class MalformedFile extends Error {}

export function bufferSource(bytes: Buffer): ByteSource {
  return {
    size: bytes.length,
    read: async (at, length) => {
      if (at < 0 || length < 0 || at + length > bytes.length) throw new MalformedFile('out of the data')
      return bytes.subarray(at, at + length)
    }
  }
}

/** However the file is made, reading it ends, and takes little memory. */
export function limited(source: ByteSource): ByteSource {
  let bytes = 0
  let reads = 0
  return {
    size: source.size,
    read: (at, length) => {
      if (at < 0 || length < 0 || at + length > source.size) throw new MalformedFile('out of the file')
      bytes += length
      if (++reads > MAX_READS || bytes > MAX_READ_BYTES) throw new MalformedFile('too much to read')
      return source.read(at, length)
    }
  }
}

export const text = (bytes: Buffer, start = 0, end = bytes.length) => bytes.toString('latin1', start, end)

// --- ID3 (MP3) ---

const syncsafe = (bytes: Buffer, at: number) =>
  ((bytes[at] & 0x7f) << 21) | ((bytes[at + 1] & 0x7f) << 14) | ((bytes[at + 2] & 0x7f) << 7) | (bytes[at + 3] & 0x7f)

/** Takes out the zero that was put after each 0xFF. */
function resynchronize(bytes: Buffer): Buffer {
  const result = Buffer.allocUnsafe(bytes.length)
  let length = 0
  for (let i = 0; i < bytes.length; i++) {
    result[length++] = bytes[i]
    if (bytes[i] === 0xff && bytes[i + 1] === 0) i++
  }
  return result.subarray(0, length)
}

/** One part of a file, or of a copy of it in memory. */
export interface Part {
  source: ByteSource
  start: number
  end: number
}

/** The frames with one of these names, without what the tag did to their bytes. The others are not read. */
export async function* id3Frames(file: ByteSource, wanted: ReadonlySet<string>): AsyncGenerator<Part & { id: string; version: number }> {
  const header = await file.read(0, 10)
  const version = header[3]
  const flags = header[5]
  if (version < 2 || version > 4 || (version === 2 && flags & 0x40)) return
  let source = file
  let at = 10
  let end = Math.min(10 + syncsafe(header, 6), file.size)
  // Until 2.3, the sizes are the ones from before the zeros were put in
  if (version < 4 && flags & 0x80) {
    source = bufferSource(resynchronize(await file.read(at, Math.min(end - at, MAX_READ_BYTES / 2))))
    at = 0
    end = source.size
  }
  if (version > 2 && flags & 0x40) {
    const size = await source.read(at, 4)
    at += version === 4 ? syncsafe(size, 0) : 4 + size.readUInt32BE(0)
  }

  const headLength = version === 2 ? 6 : 10
  while (at + headLength < end) {
    const head = await source.read(at, headLength)
    const id = text(head, 0, version === 2 ? 3 : 4)
    // What comes after the last frame is only room
    if (!/^[A-Z0-9]+$/.test(id)) return
    const isSyncsafe = version === 4 && (head.readUInt32BE(4) & 0x80808080) === 0
    const size = version === 2 ? head.readUIntBE(3, 3) : isSyncsafe ? syncsafe(head, 4) : head.readUInt32BE(4)
    let start = at + headLength
    at = start + size
    if (at > end) return
    if (!wanted.has(id) || size === 0) continue

    const frameFlags = version === 2 ? 0 : head[9]
    const isUnreadable = version === 3 ? frameFlags & 0xc0 : frameFlags & 0x0c
    if (isUnreadable) continue
    if (version === 3 && frameFlags & 0x20) start += 1
    if (version === 4) start += (frameFlags & 0x40 ? 1 : 0) + (frameFlags & 0x01 ? 4 : 0)
    if (start >= at) continue
    if (version === 4 && (frameFlags & 0x02 || flags & 0x80)) {
      const frame = resynchronize(await source.read(start, at - start))
      yield { id, version, source: bufferSource(frame), start: 0, end: frame.length }
    } else yield { id, version, source, start, end: at }
  }
}

/** Where the tag ends: some programs put one before a FLAC. */
async function afterId3(file: ByteSource): Promise<number> {
  const header = await file.read(0, 10)
  return 10 + syncsafe(header, 6) + (header[5] & 0x10 ? 10 : 0)
}

// --- FLAC ---

/** The blocks of one type. */
export async function* flacBlocks(file: ByteSource, start: number, wanted: number): AsyncGenerator<Part> {
  let at = start + 4
  for (let isLast = false; !isLast; ) {
    const head = await file.read(at, 4)
    isLast = (head[0] & 0x80) !== 0
    const type = head[0] & 0x7f
    const end = at + 4 + head.readUIntBE(1, 3)
    if (type === 127) return
    if (type === wanted) yield { source: file, start: at + 4, end }
    at = end
  }
}

// --- MP4 ---

export interface Box {
  type: string
  start: number
  end: number
}

export async function* boxes(file: ByteSource, start: number, end: number): AsyncGenerator<Box> {
  let at = start
  while (at + 8 <= end) {
    const head = await file.read(at, 8)
    let size = head.readUInt32BE(0)
    let headLength = 8
    if (size === 1) {
      size = Number((await file.read(at + 8, 8)).readBigUInt64BE(0))
      headLength = 16
    } else if (size === 0) size = end - at
    if (size < headLength || at + size > end) throw new MalformedFile('a box does not fit in its parent')
    yield { type: text(head, 4), start: at + headLength, end: at + size }
    at += size
  }
}

/** Every box at the end of a path. The path is fixed, so boxes inside boxes never go deeper than it. */
export async function* boxesAt(file: ByteSource, path: readonly string[], start = 0, end = file.size): AsyncGenerator<Box> {
  const [wanted, ...rest] = path
  for await (const box of boxes(file, start, end)) {
    if (box.type !== wanted) continue
    if (rest.length === 0) {
      yield box
      continue
    }
    // QuickTime writes this one without the version that MP4 has
    const skip = wanted === 'meta' && text(await file.read(box.start, 8), 4) !== 'hdlr' ? 4 : 0
    yield* boxesAt(file, rest, box.start + skip, box.end)
  }
}

// --- Ogg (Vorbis and Opus), and the comments that FLAC has too ---

/** The second packet of the audio stream, which may take many pages. */
async function readOggComments(file: ByteSource): Promise<Buffer | null> {
  let at = 0
  let stream: number | null = null
  let packets = 0
  let length = 0
  const parts: Buffer[] = []
  while (at + 27 <= file.size) {
    const head = await file.read(at, 27)
    if (text(head, 0, 4) !== 'OggS') return null
    const serial = head.readUInt32LE(14)
    const lacing = await file.read(at + 27, head[26])
    const start = at + 27 + lacing.length
    const size = lacing.reduce((sum, value) => sum + value, 0)
    at = start + size
    if (stream === null) {
      const first = text(await file.read(start, Math.min(size, 8)))
      if (first !== 'OpusHead' && !first.startsWith('\x01vorbis')) continue
      stream = serial
    } else if (serial !== stream) continue

    let from = start
    let to = start
    for (const value of lacing) {
      to += value
      if (value === 255) continue
      if (packets === 1) return Buffer.concat([...parts, await file.read(from, to - from)])
      packets++
      from = to
    }
    if (packets !== 1) continue
    length += to - from
    if (length > MAX_READ_BYTES / 2) return null
    parts.push(await file.read(from, to - from))
  }
  return null
}

/** `NAME=value`, each one with its own bytes. */
export async function* commentsIn({ source, start }: Omit<Part, 'end'>): AsyncGenerator<Buffer> {
  let at = start + 4 + (await source.read(start, 4)).readUInt32LE(0)
  const count = (await source.read(at, 4)).readUInt32LE(0)
  at += 4
  for (let i = 0; i < count; i++) {
    const comment = await source.read(at + 4, (await source.read(at, 4)).readUInt32LE(0))
    at += 4 + comment.length
    yield comment
  }
}

export async function* oggComments(file: ByteSource): AsyncGenerator<Buffer> {
  const packet = await readOggComments(file)
  if (!packet) return
  const start = text(packet, 0, 8) === 'OpusTags' ? 8 : text(packet, 0, 7) === '\x03vorbis' ? 7 : packet.length
  yield* commentsIn({ source: bufferSource(packet), start })
}

// --- Which one it is ---

export type Container = { kind: 'id3' | 'ogg' | 'mp4' } | { kind: 'flac'; start: number }

/** Told by the bytes and not by the extension. Some programs put an ID3 tag before a FLAC, and then the file is both. */
export async function containersOf(file: ByteSource): Promise<Container[]> {
  if (file.size < 12) return []
  const start = await file.read(0, 12)
  if (text(start, 0, 3) === 'ID3') {
    const next = await afterId3(file)
    const isFlac = next + 4 <= file.size && text(await file.read(next, 4)) === 'fLaC'
    return [{ kind: 'id3' }, ...(isFlac ? [{ kind: 'flac', start: next } as const] : [])]
  }
  if (text(start, 0, 4) === 'fLaC') return [{ kind: 'flac', start: 0 }]
  if (text(start, 0, 4) === 'OggS') return [{ kind: 'ogg' }]
  if (text(start, 4, 8) === 'ftyp') return [{ kind: 'mp4' }]
  return []
}

/** Opens the file only to read, and only the parts that matter. Rejects when it cannot be read. */
export async function withFile<T>(path: string, work: (source: ByteSource) => Promise<T>): Promise<T> {
  const file = await open(path, 'r')
  try {
    const { size } = await file.stat()
    return await work({
      size,
      read: async (at, length) => {
        const bytes = Buffer.alloc(length)
        let done = 0
        while (done < length) {
          const { bytesRead } = await file.read(bytes, done, length - done, at + done)
          // It got shorter while it was read
          if (bytesRead === 0) throw new MalformedFile('the file ended')
          done += bytesRead
        }
        return bytes
      }
    })
  } finally {
    await file.close()
  }
}
