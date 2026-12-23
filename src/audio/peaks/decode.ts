import { InvalidAudioError, type Track } from './track'

/** Samples of one moment of the file, one array per channel. */
export type Sink = (time: number, planes: Float32Array[], sampleRate: number) => void

/** Packets waiting in the decoder: enough to keep it busy, few enough to stay small. */
const QUEUE = 64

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
      sink(audio.timestamp / 1e6, planes, audio.sampleRate)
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
