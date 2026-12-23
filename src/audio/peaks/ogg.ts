import { ascii, view, type Reader } from './reader'
import { indexFrames, InvalidAudioError, type Frame, type Track } from './track'

interface Page {
  offset: number
  size: number
  serial: number
  /** Position after the last packet that ends here, in samples; -1 when none ends. */
  granule: number
  continued: boolean
  lacing: Uint8Array
  body: Uint8Array
}

async function readPage(reader: Reader, offset: number): Promise<Page | null> {
  const head = await reader.bytes(offset, 27)
  if (head.length < 27 || ascii(head) !== 'OggS') return null
  const data = view(head)
  const flags = head[5]
  const low = data.getUint32(6, true)
  const high = data.getInt32(10, true)
  const serial = data.getUint32(14, true)
  const lacing = (await reader.bytes(offset + 27, head[26])).slice()
  const length = lacing.reduce((sum, value) => sum + value, 0)
  const body = await reader.bytes(offset + 27 + lacing.length, length)
  if (body.length < length) return null
  return {
    offset,
    size: 27 + lacing.length + length,
    serial,
    granule: high === -1 ? -1 : high * 2 ** 32 + low,
    continued: (flags & 1) !== 0,
    lacing,
    body
  }
}

function join(parts: Uint8Array[]): Uint8Array {
  if (parts.length === 1) return parts[0]
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}

/** Samples of one Opus packet at 48 kHz, read from its first bytes. */
export function opusSamples(packet: Uint8Array): number {
  if (packet.length === 0) return 0
  const config = packet[0] >> 3
  const frame = config < 12 ? [480, 960, 1920, 2880][config & 3] : config < 16 ? [480, 960][config & 1] : [120, 240, 480, 960][config & 3]
  const code = packet[0] & 3
  return frame * (code === 0 ? 1 : code === 3 ? packet[1] & 0x3f : 2)
}

/** The three Vorbis headers in the layout that decoders take: count, lengths, contents. */
function xiphLace(headers: Uint8Array[]): Uint8Array {
  const sizes: number[] = [headers.length - 1]
  for (const header of headers.slice(0, -1)) {
    let left = header.length
    while (left >= 255) {
      sizes.push(255)
      left -= 255
    }
    sizes.push(left)
  }
  return join([new Uint8Array(sizes), ...headers])
}

export async function openOgg(reader: Reader, onProgress: () => void): Promise<Track> {
  // The headers: one packet for Opus, three for Vorbis
  const headers: Uint8Array[] = []
  let parts: Uint8Array[] = []
  let serial: number | null = null
  let offset = 0
  let wanted = 1
  while (headers.length < wanted) {
    const page = await readPage(reader, offset)
    if (!page) throw new InvalidAudioError()
    offset += page.size
    serial ??= page.serial
    if (page.serial !== serial) continue
    let at = 0
    for (const length of page.lacing) {
      parts.push(page.body.slice(at, at + length))
      at += length
      if (length === 255) continue
      headers.push(join(parts))
      parts = []
      if (headers.length === 1 && ascii(headers[0], 1, 6) === 'vorbis') wanted = 3
    }
  }

  const id = headers[0]
  const isOpus = ascii(id, 0, 8) === 'OpusHead'
  if (!isOpus && ascii(id, 1, 6) !== 'vorbis') throw new InvalidAudioError('Unsupported Ogg codec')
  const channels = isOpus ? id[9] : id[11]
  const sampleRate = isOpus ? 48000 : view(id).getUint32(12, true)
  const preSkip = isOpus ? view(id).getUint16(10, true) : 0
  if (!channels || !sampleRate) throw new InvalidAudioError()

  async function* frames(at: number, time: number): AsyncGenerator<Frame> {
    let pending: Uint8Array[] = []
    let start = time
    for (;;) {
      const page = await readPage(reader, at)
      if (!page) return
      at += page.size
      if (page.serial !== serial) continue
      const packets: Uint8Array[] = []
      let inBody = 0
      // Reading from the middle: the start of a packet that continues here was not read
      let skipping = page.continued && pending.length === 0
      for (const length of page.lacing) {
        if (!skipping) pending.push(page.body.slice(inBody, inBody + length))
        inBody += length
        if (length === 255) continue
        if (!skipping) packets.push(join(pending))
        pending = []
        skipping = false
      }
      if (packets.length === 0) continue
      const end = page.granule < 0 ? start : Math.max(start, (page.granule - preSkip) / sampleRate)
      // Vorbis packets do not say their length, so the page is shared out among them
      const sizes = isOpus
        ? packets.map((packet) => opusSamples(packet) / 48000)
        : packets.map(() => (end - start) / packets.length)
      const resume = { offset: page.offset, time: start }
      for (let i = 0; i < packets.length; i++) {
        yield { data: packets[i], time: start, duration: sizes[i], resume }
        start += sizes[i]
      }
      // The position of the page is the truth, when it has one
      if (page.granule >= 0) start = end
    }
  }

  return {
    ...(await indexFrames(frames, offset, onProgress)),
    sampleRate,
    channels,
    codec: {
      codec: isOpus ? 'opus' : 'vorbis',
      sampleRate,
      numberOfChannels: channels,
      description: isOpus ? id : xiphLace(headers)
    }
  }
}
