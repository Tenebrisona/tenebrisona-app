import { InvalidAudioError, type Track } from './track'

/** Samples of one moment of the file, one array per channel. */
export type Sink = (time: number, planes: Float32Array[], sampleRate: number) => void

/** Packets waiting in the decoder: enough to keep it busy, few enough to stay small. */
const QUEUE = 64

/**
 * Where each output of the decoder is, when what the decoder says of it is only right from the start of
 * the file: it leaves something out wherever it starts, and counts on as if it had not.
 */
function outputTimes({ codec, description }: AudioDecoderConfig): (times: number[], output: number) => number | undefined {
  // A block is heard only with the next one, so the first packet gives nothing
  if (codec === 'vorbis') return (times, output) => times[output + 1]
  if (codec === 'opus' && description instanceof Uint8Array && description.length >= 12) {
    const skipped = (description[10] | (description[11] << 8)) / 48_000
    return (times, output) => (output === 0 ? times[0] + skipped : times[output])
  }
  return () => undefined
}

/**
 * Decodes from `from` to the end, a packet at a time, so memory does not grow
 * with the file. `pause` holds the reading back; returning false ends it.
 */
export async function decodeTrack(
  track: Track,
  from: number,
  sink: Sink,
  pause: () => Promise<boolean> | boolean = () => true
): Promise<void> {
  const { codec } = track
  if ('pcm' in codec) {
    for await (const { data, time } of track.packets(from)) {
      sink(time, codec.pcm(data), track.sampleRate)
      if (!(await pause())) return
    }
    return
  }

  const timeOf = outputTimes(codec)
  /** Of the packets, in order. */
  const times: number[] = []
  let failure: Error | null = null
  let decoded = 0
  let wake = () => {}
  const decoder = new AudioDecoder({
    output: (audio) => {
      const planes = Array.from({ length: audio.numberOfChannels }, (_, planeIndex) => {
        const plane = new Float32Array(audio.numberOfFrames)
        audio.copyTo(plane, { planeIndex, format: 'f32-planar' })
        return plane
      })
      decoded++
      sink(timeOf(times, decoded - 1) ?? audio.timestamp / 1e6, planes, audio.sampleRate)
      audio.close()
      wake()
    },
    error: (error) => {
      failure = error
      wake()
    }
  })
  try {
    decoder.configure(codec)
    decoder.addEventListener('dequeue', () => wake())
    for await (const { data, time } of track.packets(from)) {
      while (decoder.decodeQueueSize > QUEUE && !failure) {
        await new Promise<void>((resolve) => (wake = resolve))
      }
      if (failure) break
      times.push(time)
      decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(time * 1e6), data }))
      if (!(await pause())) return
    }
    if (!failure) await decoder.flush()
  } catch (error) {
    failure ??= error as Error
  } finally {
    if (decoder.state !== 'closed') decoder.close()
  }
  // A damaged stretch at the end is forgiven; nothing at all is not
  if (failure && decoded === 0) throw new InvalidAudioError(failure.message)
}
