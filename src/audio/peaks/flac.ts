import { ascii, type Reader } from './reader'
import { id3Length, indexFrames, InvalidAudioError, type Frame, type Track } from './track'

const RATES = [0, 88200, 176400, 192000, 8000, 16000, 22050, 24000, 32000, 44100, 48000, 96000]
const HEADER_BYTES = 16

function crc8(bytes: Uint8Array, length: number): number {
  let crc = 0
  for (let i = 0; i < length; i++) {
    crc ^= bytes[i]
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x80 ? (crc << 1) ^ 0x07 : crc << 1) & 0xff
  }
  return crc
}

/** Samples in the frame that starts here, or null. The checksum tells a header from audio that looks like one. */
export function flacBlockSize(b: Uint8Array): number | null {
  if (b.length < 6 || b[0] !== 0xff || (b[1] & 0xfe) !== 0xf8) return null
  const sizeCode = b[2] >> 4
  const rateCode = b[2] & 0xf
  if (sizeCode === 0 || rateCode === 15 || b[3] >> 4 > 10 || b[3] & 1) return null
  // The frame number is coded like UTF-8: the leading ones say how many bytes
  const lead = Math.clz32(~(b[4] << 24))
  if (lead === 1 || lead > 7) return null
  let at = 4 + Math.max(1, lead)
  let size = sizeCode === 1 ? 192 : sizeCode <= 5 ? 576 << (sizeCode - 2) : sizeCode >= 8 ? 256 << (sizeCode - 8) : 0
  if (sizeCode === 6) size = b[at++] + 1
  if (sizeCode === 7) {
    size = ((b[at] << 8) | b[at + 1]) + 1
    at += 2
  }
  if (rateCode === 12) at += 1
  if (rateCode === 13 || rateCode === 14) at += 2
  return at < b.length && crc8(b, at) === b[at] ? size : null
}

export async function openFlac(reader: Reader, onProgress: () => void): Promise<Track> {
  let offset = await id3Length(reader)
  if (ascii(await reader.bytes(offset, 4)) !== 'fLaC') throw new InvalidAudioError()
  offset += 4
  let info: Uint8Array | null = null
  for (;;) {
    const head = await reader.bytes(offset, 4)
    if (head.length < 4) throw new InvalidAudioError()
    const length = (head[1] << 16) | (head[2] << 8) | head[3]
    if ((head[0] & 0x7f) === 0) info = (await reader.bytes(offset + 4, 34)).slice()
    offset += 4 + length
    if (head[0] & 0x80) break
  }
  if (!info || info.length < 34) throw new InvalidAudioError()
  const sampleRate = (info[10] << 12) | (info[11] << 4) | (info[12] >> 4)
  const channels = ((info[12] >> 1) & 7) + 1
  const minBytes = (info[4] << 16) | (info[5] << 8) | info[6]
  if (!sampleRate) throw new InvalidAudioError()
  // What the decoder expects: the file signature and this one block, marked as the last
  const description = new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0x80, 0, 0, 34, ...info])

  async function nextHeader(from: number): Promise<number> {
    let at = from
    while (at < reader.size) {
      const chunk = await reader.bytes(at, 65536)
      for (let i = 0; i + HEADER_BYTES <= chunk.length; i++) {
        if (chunk[i] === 0xff && (chunk[i + 1] & 0xfe) === 0xf8 && flacBlockSize(chunk.subarray(i, i + HEADER_BYTES))) {
          return at + i
        }
      }
      if (at + chunk.length >= reader.size) break
      at += chunk.length - HEADER_BYTES + 1
    }
    return reader.size
  }

  async function* frames(at: number, time: number): AsyncGenerator<Frame> {
    while (at < reader.size) {
      const samples = flacBlockSize(await reader.bytes(at, HEADER_BYTES))
      if (!samples) return
      const next = await nextHeader(at + Math.max(minBytes, 6))
      const data = await reader.bytes(at, next - at)
      const rate = RATES[data[2] & 0xf] || sampleRate
      yield { data, time, duration: samples / rate, resume: { offset: at, time } }
      time += samples / rate
      at = next
    }
  }

  return {
    ...(await indexFrames(frames, await nextHeader(offset), onProgress)),
    sampleRate,
    channels,
    codec: { codec: 'flac', sampleRate, numberOfChannels: channels, description }
  }
}
