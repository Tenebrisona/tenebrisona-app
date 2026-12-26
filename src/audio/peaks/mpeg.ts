import { FRAME_HEADER_BYTES as HEADER_BYTES, type SeekIndex } from '../../shared/seek-index'
import { ascii, WINDOW, type Reader } from './reader'
import { id3Length, INDEX_STEP, InvalidAudioError, seekIn, type Frame, type Track } from './track'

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

/**
 * What an encoder adds around the sound, in samples. LAME and FFmpeg write it after the Xing
 * fields, and without it a track made to loop has a hole at its joint.
 */
function encoderPadding(tag: Uint8Array, at: number): { delay: number; padding: number } {
  const flags = tag[at + 7]
  const fields = [4, 4, 100, 4].reduce((sum, size, bit) => sum + (flags & (1 << bit) ? size : 0), 0)
  const encoder = at + 8 + fields
  if (tag.length < encoder + 24 || !['LAME', 'Lavf', 'Lavc'].includes(ascii(tag, encoder))) return { delay: 0, padding: 0 }
  const [a, b, c] = tag.subarray(encoder + 21)
  // The decoder is late by its own delay
  return { delay: ((a << 4) | (b >> 4)) + DECODER_DELAY, padding: Math.max(0, (((b & 0xf) << 8) | c) - DECODER_DELAY) }
}
const DECODER_DELAY = 529

/** Read at once to look for headers: a whole window of the reader. */
const SCAN_BYTES = WINDOW

/** `known` is the table that an earlier reading of the same file left, and takes the place of the whole scan. */
export async function openFrames(reader: Reader, format: 'mp3' | 'adts', onProgress: () => void, known?: SeekIndex | null): Promise<Track> {
  const parse = format === 'mp3' ? mp3Header : adtsHeader
  const remembered = known && parse(new Uint8Array(known.frameHeader))
  if (known && remembered?.sampleRate === known.sampleRate) return trackOf(remembered, known)
  let first = await findFrame(reader, await id3Length(reader), parse)
  if (first === null) throw new InvalidAudioError()
  const frameHeader = await reader.bytes(first, HEADER_BYTES)
  const header = parse(frameHeader)!
  let around = { delay: 0, padding: 0 }
  if (format === 'mp3') {
    // The Xing or Info frame only describes the file: players do not play it
    const tag = await reader.bytes(first, header.size)
    for (const at of [13, 21, 36]) {
      if (['Xing', 'Info'].includes(ascii(tag, at))) {
        around = encoderPadding(tag, at)
        first += header.size
        break
      }
    }
  }
  const { sampleRate } = header
  const startTime = -around.delay / sampleRate

  /** The same walk as `frames`, but without a promise for each header: three hours have 400,000. */
  async function scan(): Promise<{ points: { offset: number; samples: number }[]; samples: number }> {
    const points = [{ offset: first!, samples: 0 }]
    const step = INDEX_STEP * sampleRate
    let offset = first!
    let samples = 0
    while (offset + HEADER_BYTES <= reader.size) {
      const chunk = await reader.bytes(offset, SCAN_BYTES)
      let at = 0
      let isLost = false
      while (at + HEADER_BYTES <= chunk.length) {
        const frame = parse(chunk.subarray(at, at + HEADER_BYTES))
        isLost = frame?.kind !== header.kind
        if (!frame || isLost) break
        if (offset + at + frame.size > reader.size) return { points, samples }
        if (samples >= points[points.length - 1].samples + step) points.push({ offset: offset + at, samples })
        at += frame.size
        samples += frame.samples
      }
      offset += at
      onProgress()
      if (!isLost) continue
      const next = await findFrame(reader, offset + 1, parse, header.kind)
      if (next === null) break
      offset = next
    }
    return { points, samples }
  }

  const { points, samples } = await scan()
  const duration = startTime + (samples - around.padding) / sampleRate
  if (samples === 0 || !(duration > 0)) throw new InvalidAudioError()
  return trackOf(header, { duration, sampleRate, startTime, frameHeader: [...frameHeader], points })

  function trackOf(header: Header, seekIndex: SeekIndex): Track {
    const { duration, sampleRate, startTime, points } = seekIndex
    const index = points.map(({ offset, samples }) => ({ offset, time: startTime + samples / sampleRate }))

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
      duration,
      sampleRate,
      channels: header.channels,
      codec: { codec: header.codec, sampleRate, numberOfChannels: header.channels },
      seekIndex,
      packets(from) {
        const { offset, time } = seekIn(index, from)
        return frames(offset, time)
      },
      async stretch(from, to) {
        const { offset, time } = seekIn(index, from)
        const until = index.find((point) => point.time >= to)?.offset ?? reader.size
        return { data: await reader.bytes(offset, until - offset), time }
      }
    }
  }
}
