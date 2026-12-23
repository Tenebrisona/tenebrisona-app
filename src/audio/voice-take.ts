export const TAKE_SECONDS = 5
/** Under this, as in the meter, the microphone gave nothing. */
const SILENCE_DB = -80
/** At both ends, so that the repetition does not click. */
const EDGE_SECONDS = 0.01
/** A click on the button by accident. */
const MIN_SECONDS = 0.2
/** Lossless, when the browser has it. */
const FORMAT = 'audio/webm;codecs=pcm'

export interface TakeRecorder {
  /** Settles when the time is over, at finish, or when the microphone closes. */
  finished: Promise<void>
  finish: () => void
  /** What was recorded, or null if nothing was heard. */
  read: () => Promise<AudioBuffer | null>
}

/** Records the microphone in memory. Nothing here touches the disk or the speakers. */
export function recordTake(ctx: BaseAudioContext, stream: MediaStream): TakeRecorder {
  const recorder = new MediaRecorder(stream, MediaRecorder.isTypeSupported(FORMAT) ? { mimeType: FORMAT } : {})
  const parts: Blob[] = []
  recorder.ondataavailable = ({ data }) => parts.push(data)
  const finish = () => {
    clearTimeout(timer)
    if (recorder.state !== 'inactive') recorder.stop()
  }
  const finished = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve()
    recorder.onerror = () => reject(new Error('The microphone could not be recorded'))
  })
  recorder.start()
  const timer = setTimeout(finish, TAKE_SECONDS * 1000)
  return {
    finished,
    finish,
    read: async () => {
      const bytes = await new Blob(parts.splice(0)).arrayBuffer()
      return bytes.byteLength === 0 ? null : trimTake(await ctx.decodeAudioData(bytes))
    }
  }
}

/** At most TAKE_SECONDS of one channel, with soft ends, or null if it is silent. */
export function trimTake(recorded: AudioBuffer): AudioBuffer | null {
  const { sampleRate } = recorded
  const length = Math.min(recorded.length, Math.round(TAKE_SECONDS * sampleRate))
  if (length < MIN_SECONDS * sampleRate) return null
  const samples = recorded.getChannelData(0).slice(0, length)
  const power = samples.reduce((sum, x) => sum + x * x, 0) / length
  if (10 * Math.log10(power) < SILENCE_DB) return null
  const edge = Math.round(EDGE_SECONDS * sampleRate)
  for (let i = 0; i < edge; i++) {
    samples[i] *= i / edge
    samples[length - 1 - i] *= i / edge
  }
  const take = new AudioBuffer({ length, sampleRate })
  take.copyToChannel(samples, 0)
  return take
}
