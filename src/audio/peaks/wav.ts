import { ascii, view, type Reader } from './reader'
import { InvalidAudioError, type Track } from './track'

type ReadSample = (data: DataView, offset: number) => number

function sampleReader(format: number, bits: number): ReadSample | null {
  if (format === 1) {
    if (bits === 8) return (d, o) => (d.getUint8(o) - 128) / 128
    if (bits === 16) return (d, o) => d.getInt16(o, true) / 32768
    if (bits === 24) return (d, o) => (d.getUint16(o, true) | (d.getInt8(o + 2) << 16)) / 8388608
    if (bits === 32) return (d, o) => d.getInt32(o, true) / 2147483648
  }
  if (format === 3) {
    if (bits === 32) return (d, o) => d.getFloat32(o, true)
    if (bits === 64) return (d, o) => d.getFloat64(o, true)
  }
  return null
}

const BLOCK_SECONDS = 0.5

export async function openWav(reader: Reader): Promise<Track> {
  let offset = 12
  let fmt: { format: number; channels: number; sampleRate: number; align: number; bits: number } | null = null
  while (offset + 8 <= reader.size) {
    const head = await reader.bytes(offset, 8)
    const id = ascii(head)
    const declared = view(head).getUint32(4, true)
    offset += 8
    if (id === 'fmt ') {
      const body = view(await reader.bytes(offset, Math.min(declared, 40)))
      if (body.byteLength < 16) break
      let format = body.getUint16(0, true)
      // The extensible format carries the real one further on
      if (format === 0xfffe && body.byteLength >= 26) format = body.getUint16(24, true)
      fmt = {
        format,
        channels: body.getUint16(2, true),
        sampleRate: body.getUint32(4, true),
        align: body.getUint16(12, true),
        bits: body.getUint16(14, true)
      }
    } else if (id === 'data') {
      if (!fmt) break
      const read = sampleReader(fmt.format, fmt.bits)
      const { channels, sampleRate, align } = fmt
      if (!read || !channels || !sampleRate || align < (channels * fmt.bits) / 8) break
      const start = offset
      // A recorder that was interrupted leaves the size at 0 or at the maximum
      const rest = reader.size - start
      const length = declared === 0 || declared > rest ? rest : declared
      const frames = Math.floor(length / align)
      if (frames === 0) break
      const bytesPerSample = fmt.bits / 8

      return {
        duration: frames / sampleRate,
        sampleRate,
        channels,
        codec: {
          pcm: (data) => {
            const samples = view(data)
            const count = Math.floor(data.length / align)
            return Array.from({ length: channels }, (_, channel) => {
              const plane = new Float32Array(count)
              for (let i = 0; i < count; i++) plane[i] = read(samples, i * align + channel * bytesPerSample)
              return plane
            })
          }
        },
        async *packets(from) {
          const block = Math.round(BLOCK_SECONDS * sampleRate)
          for (let frame = Math.min(frames, Math.max(0, Math.floor(from * sampleRate))); frame < frames; frame += block) {
            const data = await reader.bytes(start + frame * align, Math.min(block, frames - frame) * align)
            if (data.length === 0) return
            yield { data, time: frame / sampleRate }
          }
        }
      }
    }
    offset += declared + (declared % 2)
  }
  throw new InvalidAudioError()
}
