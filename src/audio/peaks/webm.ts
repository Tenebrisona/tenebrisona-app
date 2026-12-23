import { ascii, view, type Reader } from './reader'
import { opusSamples } from './ogg'
import { indexFrames, InvalidAudioError, type Frame, type Track } from './track'

/** Elements read into, instead of skipped: this also handles the unknown sizes of recordings. */
const SEGMENT = 0x18538067
const CLUSTER = 0x1f43b675
const BLOCK_GROUP = 0xa0
const INFO = 0x1549a966
const TRACKS = 0x1654ae6b
const TRACK_ENTRY = 0xae
const AUDIO = 0xe1
const ENTERED = new Set([SEGMENT, CLUSTER, BLOCK_GROUP, INFO, TRACKS, TRACK_ENTRY, AUDIO])

/** A variable length integer; `marker` keeps the length bit, as ids do. */
function vint(b: Uint8Array, at: number, marker: boolean): { value: number; length: number } | null {
  const length = Math.clz32(b[at]) - 23
  if (length < 1 || length > 8 || at + length > b.length) return null
  let value = marker ? b[at] : b[at] & (0xff >> length)
  let unknown = !marker && value === 0xff >> length
  for (let i = 1; i < length; i++) {
    value = value * 256 + b[at + i]
    unknown &&= b[at + i] === 0xff
  }
  return { value: unknown ? -1 : value, length }
}

async function readElement(reader: Reader, offset: number) {
  const head = await reader.bytes(offset, 12)
  const id = vint(head, 0, true)
  const size = id && vint(head, id.length, false)
  return id && size ? { id: id.value, size: size.value, data: offset + id.length + size.length } : null
}

const uint = (b: Uint8Array) => b.reduce((value, byte) => value * 256 + byte, 0)

/** The frames inside a block, which can be packed together in three ways. */
export function blockFrames(block: Uint8Array, at: number, flags: number): Uint8Array[] {
  const lacing = (flags >> 1) & 3
  if (lacing === 0) return [block.subarray(at)]
  const count = block[at++] + 1
  const sizes: number[] = []
  if (lacing === 1) {
    for (let i = 0; i < count - 1; i++) {
      let size = 0
      while (block[at] === 255) size += block[at++]
      sizes.push(size + block[at++])
    }
  } else if (lacing === 3) {
    let size = 0
    for (let i = 0; i < count - 1; i++) {
      const next = vint(block, at, false)
      if (!next) return []
      // The first size is whole; the others are differences, centred on zero
      size = i === 0 ? next.value : size + next.value - (2 ** (7 * next.length - 1) - 1)
      sizes.push(size)
      at += next.length
    }
  } else {
    for (let i = 0; i < count - 1; i++) sizes.push((block.length - at) / count)
  }
  const frames = sizes.map((size) => block.subarray(at, (at += size)))
  frames.push(block.subarray(at))
  return frames
}

export async function openWebm(reader: Reader, onProgress: () => void): Promise<Track> {
  let offset = 0
  let scale = 1_000_000
  let firstCluster: number | null = null
  let track: { number: number; codec: string; private?: Uint8Array; sampleRate: number; channels: number } | null = null
  let entry = { number: 0, type: 0, codec: '', private: undefined as Uint8Array | undefined, sampleRate: 48000, channels: 1 }
  const keep = () => {
    if (!track && entry.type === 2) track = { ...entry }
  }

  while (offset < reader.size) {
    const element = await readElement(reader, offset)
    if (!element) break
    const { id, size, data } = element
    if (id === CLUSTER) {
      firstCluster = offset
      break
    }
    if (id === TRACK_ENTRY) {
      keep()
      entry = { number: 0, type: 0, codec: '', private: undefined, sampleRate: 48000, channels: 1 }
    }
    if (ENTERED.has(id)) {
      offset = data
      continue
    }
    if (size < 0) break
    if ([0x2ad7b1, 0xd7, 0x83, 0x86, 0x63a2, 0xb5, 0x9f].includes(id)) {
      const body = await reader.bytes(data, size)
      if (id === 0x2ad7b1) scale = uint(body)
      if (id === 0xd7) entry.number = uint(body)
      if (id === 0x83) entry.type = uint(body)
      if (id === 0x86) entry.codec = ascii(body, 0, body.length).replace(/\0+$/, '')
      if (id === 0x63a2) entry.private = body.slice()
      if (id === 0xb5) entry.sampleRate = body.length === 4 ? view(body).getFloat32(0) : view(body).getFloat64(0)
      if (id === 0x9f) entry.channels = uint(body)
    }
    offset = data + size
  }
  keep()
  // Assigned inside `keep`, which the compiler does not follow
  const audio = track as typeof entry | null
  if (!audio || firstCluster === null) throw new InvalidAudioError()
  const codec = audio.codec === 'A_OPUS' ? 'opus' : audio.codec === 'A_VORBIS' ? 'vorbis' : null
  if (!codec) throw new InvalidAudioError('Unsupported WebM codec')

  async function* frames(at: number, time: number): AsyncGenerator<Frame> {
    let cluster = { offset: at, time: 0 }
    let last = time
    while (at < reader.size) {
      const element = await readElement(reader, at)
      if (!element) return
      const { id, size, data } = element
      if (id === CLUSTER) cluster = { offset: at, time: 0 }
      if (ENTERED.has(id)) {
        at = data
        continue
      }
      if (size < 0) return
      if (id === 0xe7) cluster.time = (uint(await reader.bytes(data, size)) * scale) / 1e9
      if (id === 0xa3 || id === 0xa1) {
        const block = await reader.bytes(data, size)
        if (block.length < size) return // cut off in the middle of a recording
        const number = vint(block, 0, false)
        if (number && number.value === audio!.number) {
          const relative = view(block).getInt16(number.length)
          let start = Math.max(0, cluster.time + (relative * scale) / 1e9)
          const resume = { offset: cluster.offset, time: cluster.time }
          for (const packet of blockFrames(block, number.length + 3, block[number.length + 2])) {
            // Vorbis does not say its length: the gap to the block before is close enough
            const duration = codec === 'opus' ? opusSamples(packet) / 48000 : Math.min(0.1, Math.max(0.003, start - last))
            yield { data: packet, time: start, duration, resume }
            last = start
            start += duration
          }
        }
      }
      at = data + size
    }
  }

  return {
    ...(await indexFrames(frames, firstCluster, onProgress)),
    sampleRate: audio.sampleRate,
    channels: audio.channels,
    codec: { codec, sampleRate: audio.sampleRate, numberOfChannels: audio.channels, description: audio.private }
  }
}
