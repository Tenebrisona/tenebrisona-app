export type ClipMode = 'oneshot' | 'loop'

const EDGE_FADE = 0.005
const SEAM_BLEND = 0.01

/** Copies [start, end), fading only the edges that were really cut. */
export function cutOneShot(
  samples: Float32Array,
  start: number,
  end: number,
  fadeLength: number
): Float32Array<ArrayBuffer> {
  const clip = new Float32Array(samples.subarray(start, end))
  const fade = Math.min(fadeLength, Math.floor(clip.length / 2))
  for (let i = 0; i < fade; i++) {
    if (start > 0) clip[i] *= i / fade
    if (end < samples.length) clip[clip.length - 1 - i] *= i / fade
  }
  return clip
}

/**
 * Copies [start, end), blending its tail into the samples that precede start,
 * so that the last sample leads into the first one. The length is kept.
 */
export function cutLoop(
  samples: Float32Array,
  start: number,
  end: number,
  blendLength: number
): Float32Array<ArrayBuffer> {
  const clip = new Float32Array(samples.subarray(start, end))
  const blend = Math.min(blendLength, clip.length)
  for (let i = 0; i < blend; i++) {
    const mix = (i + 1) / blend
    const before = start - blend + i
    const lead = before >= 0 ? samples[before] : 0
    const at = clip.length - blend + i
    clip[at] = clip[at] * (1 - mix) + lead * mix
  }
  return clip
}

/** Builds a new buffer with the part of a decoded file between two times, in seconds. */
export function clipBuffer(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  { start, end }: { start: number; end: number },
  mode: ClipMode
): AudioBuffer {
  const { sampleRate, numberOfChannels, length } = buffer
  const first = Math.min(Math.round(start * sampleRate), length - 1)
  const last = Math.min(Math.max(Math.round(end * sampleRate), first + 1), length)
  const clip = ctx.createBuffer(numberOfChannels, last - first, sampleRate)
  for (let channel = 0; channel < numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel)
    const cut =
      mode === 'loop'
        ? cutLoop(samples, first, last, Math.round(SEAM_BLEND * sampleRate))
        : cutOneShot(samples, first, last, Math.round(EDGE_FADE * sampleRate))
    clip.copyToChannel(cut, channel)
  }
  return clip
}

/** Loudest absolute sample of each slice over all channels, from 0 to 1. */
export function computePeaks(channels: Float32Array[], count: number): Float32Array {
  const peaks = new Float32Array(count)
  let loudest = 0
  for (const samples of channels) {
    for (let slice = 0; slice < count; slice++) {
      const from = Math.floor((slice * samples.length) / count)
      const to = Math.max(Math.floor(((slice + 1) * samples.length) / count), from + 1)
      let peak = peaks[slice]
      for (let i = from; i < to && i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]))
      peaks[slice] = peak
      loudest = Math.max(loudest, peak)
    }
  }
  return loudest > 0 ? peaks.map((peak) => peak / loudest) : peaks
}
