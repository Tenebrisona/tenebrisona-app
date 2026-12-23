import { ascii, view, type Reader } from './reader'
import { InvalidAudioError, PREROLL, type Track } from './track'

/** MP4 and M4A, whole or fragmented. The tables say where each packet is, so only they are read. */

interface Box {
  type: string
  body: Uint8Array
}

/** The boxes directly inside these bytes. */
function children(bytes: Uint8Array): Box[] {
  const boxes: Box[] = []
  const data = view(bytes)
  for (let at = 0; at + 8 <= bytes.length;) {
    let size = data.getUint32(at)
    const header = size === 1 ? 16 : 8
    if (size === 1) size = Number(data.getBigUint64(at + 8))
    if (size === 0) size = bytes.length - at
    if (size < header) break
    boxes.push({ type: ascii(bytes, at + 4), body: bytes.subarray(at + header, at + size) })
    at += size
  }
  return boxes
}

const find = (bytes: Uint8Array | undefined, ...path: string[]): Uint8Array | undefined =>
  path.reduce((inside, type) => inside && children(inside).find((box) => box.type === type)?.body, bytes)

/** The AAC configuration, inside the descriptors of an `esds` box. */
export function audioSpecificConfig(esds: Uint8Array): Uint8Array | null {
  let at = 4
  while (at < esds.length) {
    const tag = esds[at++]
    let size = 0
    let byte: number
    do {
      byte = esds[at++]
      size = size * 128 + (byte & 0x7f)
    } while (byte & 0x80)
    if (tag === 3) at += 3 + (esds[at + 2] & 0x80 ? 2 : 0)
    else if (tag === 4) at += 13
    else if (tag === 5) return esds.slice(at, at + size)
    else at += size
  }
  return null
}

interface Samples {
  offsets: number[]
  sizes: number[]
  /** In the time scale of the track. */
  times: number[]
  end: number
}

/** A table box: a count, then rows of 32-bit numbers. */
function rows(body: Uint8Array | undefined, width: number, skip = 4): number[][] {
  if (!body) return []
  const data = view(body)
  const count = Math.min(data.getUint32(skip), Math.floor((body.length - skip - 4) / (width * 4)))
  return Array.from({ length: count }, (_, i) =>
    Array.from({ length: width }, (_, j) => data.getUint32(skip + 4 + (i * width + j) * 4))
  )
}

function fromTables(stbl: Uint8Array, samples: Samples): void {
  const stsz = find(stbl, 'stsz')
  if (!stsz) return
  const fixed = view(stsz).getUint32(4)
  const count = view(stsz).getUint32(8)
  const sizes = fixed ? Array<number>(count).fill(fixed) : rows(stsz, 1, 8).map(([size]) => size)
  const large = find(stbl, 'co64')
  const chunks = large ? rows(large, 2).map(([high, low]) => high * 2 ** 32 + low) : rows(find(stbl, 'stco'), 1).map(([at]) => at)
  const perChunk = rows(find(stbl, 'stsc'), 3)
  let sample = 0
  let run = 0
  for (let chunk = 0; chunk < chunks.length && sample < sizes.length; chunk++) {
    while (run + 1 < perChunk.length && perChunk[run + 1][0] <= chunk + 1) run++
    let at = chunks[chunk]
    for (let i = 0; i < (perChunk[run]?.[1] ?? 0) && sample < sizes.length; i++, sample++) {
      samples.offsets.push(at)
      samples.sizes.push(sizes[sample])
      at += sizes[sample]
    }
  }
  let index = 0
  for (const [amount, delta] of rows(find(stbl, 'stts'), 2)) {
    for (let i = 0; i < amount && index < samples.offsets.length; i++, index++) {
      samples.times.push(samples.end)
      samples.end += delta
    }
  }
}

/** The samples of one fragment. Offsets are counted from the start of its `moof`. */
function fromFragment(moof: Uint8Array, start: number, trackId: number, defaults: [number, number], samples: Samples): void {
  for (const traf of children(moof).filter((box) => box.type === 'traf')) {
    const tfhd = find(traf.body, 'tfhd')
    if (!tfhd || view(tfhd).getUint32(4) !== trackId) continue
    const flags = view(tfhd).getUint32(0) & 0xffffff
    let at = 8
    let base = start
    let [duration, size] = defaults
    if (flags & 0x1) {
      base = Number(view(tfhd).getBigUint64(at))
      at += 8
    }
    if (flags & 0x2) at += 4
    if (flags & 0x8) {
      duration = view(tfhd).getUint32(at)
      at += 4
    }
    if (flags & 0x10) size = view(tfhd).getUint32(at)

    let next = base
    for (const { type, body } of children(traf.body)) {
      if (type !== 'trun') continue
      const data = view(body)
      const runFlags = data.getUint32(0) & 0xffffff
      const count = data.getUint32(4)
      let row = 8
      if (runFlags & 0x1) {
        next = base + data.getInt32(row)
        row += 4
      }
      if (runFlags & 0x4) row += 4
      for (let i = 0; i < count; i++) {
        let sampleDuration = duration
        let sampleSize = size
        if (runFlags & 0x100) {
          sampleDuration = data.getUint32(row)
          row += 4
        }
        if (runFlags & 0x200) {
          sampleSize = data.getUint32(row)
          row += 4
        }
        if (runFlags & 0x400) row += 4
        if (runFlags & 0x800) row += 4
        samples.offsets.push(next)
        samples.sizes.push(sampleSize)
        samples.times.push(samples.end)
        samples.end += sampleDuration
        next += sampleSize
      }
    }
  }
}

export async function openMp4(reader: Reader, onProgress: () => void): Promise<Track> {
  const samples: Samples = { offsets: [], sizes: [], times: [], end: 0 }
  let media: { id: number; scale: number; entry: Box } | null = null
  let defaults: [number, number] = [0, 0]
  let count = 0

  for (let offset = 0; offset + 8 <= reader.size;) {
    const head = await reader.bytes(offset, 16)
    let size = view(head).getUint32(0)
    const type = ascii(head, 4)
    const header = size === 1 ? 16 : 8
    if (size === 1) size = Number(view(head).getBigUint64(8))
    if (size === 0) size = reader.size - offset
    if (size < header) break

    if (type === 'moov') {
      const moov = (await reader.bytes(offset + header, size - header)).slice()
      for (const trak of children(moov).filter((box) => box.type === 'trak')) {
        const hdlr = find(trak.body, 'mdia', 'hdlr')
        const mdhd = find(trak.body, 'mdia', 'mdhd')
        const tkhd = find(trak.body, 'tkhd')
        const stsd = find(trak.body, 'mdia', 'minf', 'stbl', 'stsd')
        if (!hdlr || !mdhd || !tkhd || !stsd || ascii(hdlr, 8) !== 'soun') continue
        const entry = children(stsd.subarray(8))[0]
        media = { id: view(tkhd).getUint32(tkhd[0] === 1 ? 20 : 12), scale: view(mdhd).getUint32(mdhd[0] === 1 ? 20 : 12), entry }
        fromTables(find(trak.body, 'mdia', 'minf', 'stbl')!, samples)
        const trex = children(find(moov, 'mvex') ?? new Uint8Array(0)).find(
          (box) => box.type === 'trex' && view(box.body).getUint32(4) === media!.id
        )
        if (trex) defaults = [view(trex.body).getUint32(12), view(trex.body).getUint32(16)]
        break
      }
    } else if (type === 'moof' && media) {
      fromFragment(await reader.bytes(offset + header, size - header), offset, media.id, defaults, samples)
      if (++count % 200 === 0) onProgress()
    }
    offset += size
  }

  if (!media || media.entry?.type !== 'mp4a' || !media.scale) throw new InvalidAudioError('Unsupported MP4 audio')
  const { entry, scale } = media
  const fields = view(entry.body)
  // A sample entry has 28 bytes of fields before its own boxes; QuickTime versions add more
  const extra = [0, 16, 36][fields.getUint16(8)] ?? 0
  const esds = find(entry.body.subarray(28 + extra), 'esds') ?? find(entry.body.subarray(28 + extra), 'wave', 'esds')
  const config = esds && audioSpecificConfig(esds)
  if (!config || samples.offsets.length === 0) throw new InvalidAudioError()
  const channels = fields.getUint16(16) || 2
  const sampleRate = fields.getUint32(24) >>> 16 || scale

  return {
    duration: samples.end / scale,
    sampleRate,
    channels,
    codec: { codec: `mp4a.40.${config[0] >> 3}`, sampleRate, numberOfChannels: channels, description: config },
    async *packets(from) {
      let low = 0
      let high = samples.times.length - 1
      while (low < high) {
        const middle = Math.ceil((low + high) / 2)
        if (samples.times[middle] <= (from - PREROLL) * scale) low = middle
        else high = middle - 1
      }
      for (let i = low; i < samples.offsets.length; i++) {
        const data = await reader.bytes(samples.offsets[i], samples.sizes[i])
        if (data.length < samples.sizes[i]) return
        yield { data, time: samples.times[i] / scale }
      }
    }
  }
}
