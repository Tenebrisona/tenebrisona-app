import { ascii, type Reader } from './reader'
import { id3Length, indexFrames, InvalidAudioError, type Frame, type Track } from './track'

/** MP3 and AAC in ADTS: a chain of frames, each with a header that says its size. */

interface Header {
  size: number
  samples: number
  sampleRate: number
  channels: number
  /** Headers of one stream agree on this. */
  kind: number
  codec: string
}

const MP3_BITRATES = {
  v1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  v2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
}
const MP3_RATES = [44100, 48000, 32000]
const ADTS_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350]
/** Enough for the header of both formats. */
const HEADER_BYTES = 7

export function mp3Header(b: Uint8Array): Header | null {
  if (b.length < 4 || b[0] !== 0xff || (b[1] & 0xe0) !== 0xe0) return null
  const version = (b[1] >> 3) & 3 // 3 is MPEG 1, 2 is MPEG 2, 0 is MPEG 2.5
  const layer = (b[1] >> 1) & 3 // 1 is layer III
  const bitrateIndex = b[2] >> 4
  const rateIndex = (b[2] >> 2) & 3
  if (version === 1 || layer !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null
  const sampleRate = MP3_RATES[rateIndex] >> (version === 3 ? 0 : version === 2 ? 1 : 2)
  const bitrate = MP3_BITRATES[version === 3 ? 'v1' : 'v2'][bitrateIndex] * 1000
  const samples = version === 3 ? 1152 : 576
  return {
    size: Math.floor(((samples / 8) * bitrate) / sampleRate) + ((b[2] >> 1) & 1),
    samples,
    sampleRate,
    channels: b[3] >> 6 === 3 ? 1 : 2,
    kind: (version << 4) | rateIndex,
    codec: 'mp3'
  }
}

export function adtsHeader(b: Uint8Array): Header | null {
  if (b.length < HEADER_BYTES || b[0] !== 0xff || (b[1] & 0xf6) !== 0xf0) return null
  const rateIndex = (b[2] >> 2) & 0xf
  const size = ((b[3] & 3) << 11) | (b[4] << 3) | (b[5] >> 5)
  if (rateIndex >= ADTS_RATES.length || size < HEADER_BYTES) return null
  const profile = (b[2] >> 6) + 1
  return {
    size,
    samples: 1024 * ((b[6] & 3) + 1),
    sampleRate: ADTS_RATES[rateIndex],
    channels: ((b[2] & 1) << 2) | (b[3] >> 6) || 2,
    kind: (profile << 4) | rateIndex,
    codec: `mp4a.40.${profile}`
  }
}

type Parse = (bytes: Uint8Array) => Header | null

/** How far a damaged stretch is searched for the next frame. */
const RESYNC_LIMIT = 1024 * 1024

/** A frame counts only when another one of the same stream follows it, or the file ends. */
async function findFrame(reader: Reader, from: number, parse: Parse, kind?: number): Promise<number | null> {
  for (let offset = from; offset < Math.min(reader.size, from + RESYNC_LIMIT); offset++) {
    const header = parse(await reader.bytes(offset, HEADER_BYTES))
    if (!header || (kind !== undefined && header.kind !== kind)) continue
    const next = offset + header.size
    if (next + HEADER_BYTES > reader.size) return next <= reader.size + 1 ? offset : null
    if (parse(await reader.bytes(next, HEADER_BYTES))?.kind === header.kind) return offset
  }
  return null
}

export async function openFrames(reader: Reader, format: 'mp3' | 'adts', onProgress: () => void): Promise<Track> {
  const parse = format === 'mp3' ? mp3Header : adtsHeader
  let first = await findFrame(reader, await id3Length(reader), parse)
  if (first === null) throw new InvalidAudioError()
  const header = parse(await reader.bytes(first, HEADER_BYTES))!
  if (format === 'mp3') {
    // The Xing or Info frame only describes the file: players do not play it
    const tag = await reader.bytes(first, Math.min(header.size, 64))
    for (const at of [13, 21, 36]) {
      if (['Xing', 'Info'].includes(ascii(tag, at))) {
        first += header.size
        break
      }
    }
  }

  async function* frames(offset: number, time: number): AsyncGenerator<Frame> {
    while (offset + HEADER_BYTES <= reader.size) {
      let frame = parse(await reader.bytes(offset, HEADER_BYTES))
      if (!frame || frame.kind !== header.kind) {
        const next = await findFrame(reader, offset + 1, parse, header.kind)
        if (next === null) return
        offset = next
        frame = parse(await reader.bytes(offset, HEADER_BYTES))!
      }
      const data = await reader.bytes(offset, frame.size)
      if (data.length < frame.size) return // cut off in the middle of a recording
      const duration = frame.samples / frame.sampleRate
      yield { data, time, duration, resume: { offset, time } }
      offset += frame.size
      time += duration
    }
  }

  return {
    ...(await indexFrames(frames, first, onProgress)),
    sampleRate: header.sampleRate,
    channels: header.channels,
    codec: { codec: header.codec, sampleRate: header.sampleRate, numberOfChannels: header.channels }
  }
}
