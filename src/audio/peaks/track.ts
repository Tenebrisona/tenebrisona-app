import type { SeekIndex } from '../../shared/seek-index'
import type { Reader } from './reader'

export interface Packet {
  data: Uint8Array
  /** Seconds from the start of the file. */
  time: number
}

/** The sound of one file, whatever its container. */
export interface Track {
  duration: number
  sampleRate: number
  channels: number
  /** What the decoder needs, or how to read the samples when they are not compressed. */
  codec: AudioDecoderConfig | { pcm: (data: Uint8Array) => Float32Array[] }
  /** What opens the same file again without reading it, for the formats that need to be read whole the first time. */
  seekIndex?: SeekIndex
  /** Packets in order, starting a little before `from`. */
  packets(from: number): AsyncGenerator<Packet>
  /**
   * The bytes of at least [from, to), starting a little before, for the formats where any
   * stretch is a file by itself.
   */
  stretch?(from: number, to: number): Promise<Packet>
}

export interface Frame extends Packet {
  duration: number
  /** Where reading can start again to get this frame, and the time there. */
  resume: { offset: number; time: number }
}

/** Decoders need some packets before the point asked for to sound right. */
export const PREROLL = 0.3
/** Seconds between two points of an index. */
export const INDEX_STEP = 1

export class InvalidAudioError extends Error {
  constructor(message = 'The file has no audio that can be read') {
    super(message)
    this.name = 'InvalidAudioError'
  }
}

/** The last point of the index that leaves room for the preroll. */
export function seekIn(index: readonly Frame['resume'][], from: number): Frame['resume'] {
  let low = 0
  let high = index.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (index[middle].time <= from - PREROLL) low = middle
    else high = middle - 1
  }
  return index[low]
}

/**
 * Reads the whole file once, which is how the duration of a file that does not
 * declare it is found, and keeps a point to seek to for each second.
 */
export async function indexFrames(
  frames: (offset: number, time: number) => AsyncGenerator<Frame>,
  firstOffset: number,
  onProgress: () => void
): Promise<Pick<Track, 'duration' | 'packets'>> {
  const index: Frame['resume'][] = [{ offset: firstOffset, time: 0 }]
  let duration = 0
  let count = 0
  for await (const frame of frames(firstOffset, 0)) {
    duration = Math.max(duration, frame.time + frame.duration)
    if (frame.resume.time >= index[index.length - 1].time + INDEX_STEP) index.push(frame.resume)
    if (++count % 2000 === 0) onProgress()
  }
  if (count === 0 || !(duration > 0)) throw new InvalidAudioError()

  return {
    duration,
    packets(from) {
      const { offset, time } = seekIn(index, from)
      return frames(offset, time)
    }
  }
}

/** Bytes of an ID3v2 tag at the start, which can hold a large picture. */
export async function id3Length(reader: Reader): Promise<number> {
  let offset = 0
  for (;;) {
    const head = await reader.bytes(offset, 10)
    if (head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return offset
    const size = (head[6] << 21) | (head[7] << 14) | (head[8] << 7) | head[9]
    offset += 10 + size + (head[5] & 0x10 ? 10 : 0)
  }
}
