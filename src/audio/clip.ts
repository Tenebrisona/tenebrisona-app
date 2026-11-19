export type ClipMode = 'oneshot' | 'loop'

/** Longer files are streamed: decoded, they would take too much memory. */
export const MAX_DECODED_SECONDS = 600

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
 * Copies [start, end) so that its last sample leads into the first one. Only the tail changes:
 * a drum at the start keeps its attack. The length is kept.
 * With an introduction, the last sample leads into `repeat`, where the next passes start.
 */
export function cutLoop(
  samples: Float32Array,
  start: number,
  end: number,
  blendLength: number,
  repeat = start
): Float32Array<ArrayBuffer> {
  const clip = new Float32Array(samples.subarray(start, end))
  const blend = Math.min(blendLength, end - repeat)
  const lead = samples.subarray(Math.max(repeat - blend, 0), repeat)
  const tail = clip.subarray(clip.length - blend)
  const likeness = lead.length === blend ? correlation(tail, lead) : -1
  // Without sound before the start, or with one that would cancel the tail, a blend would leave a hole
  if (likeness < MIN_LIKENESS) slopeInto(clip, blend, repeat - start)
  else crossfade(tail, lead, likeness)
  return clip
}

/** Below this, two sounds cancel each other too much to be blended. */
const MIN_LIKENESS = -0.5
/** A step up to this many times the largest one around it is not heard as a click. */
const NATURAL_STEP = 1.5

/** From -1, for opposite sounds, to 1. */
function correlation(a: Float32Array, b: Float32Array): number {
  let [product, powerA, powerB] = [0, 0, 0]
  for (let i = 0; i < a.length; i++) {
    product += a[i] * b[i]
    powerA += a[i] ** 2
    powerB += b[i] ** 2
  }
  const power = Math.sqrt(powerA * powerB)
  return power > 0 ? product / power : 0
}

/** Turns `tail` into `lead` with the same power all the way. */
function crossfade(tail: Float32Array, lead: Float32Array, likeness: number): void {
  for (let i = 0; i < tail.length; i++) {
    const mix = (i + 1) / tail.length
    const level = Math.sqrt((1 - mix) ** 2 + mix ** 2 + 2 * mix * (1 - mix) * likeness)
    tail[i] = (tail[i] * (1 - mix) + lead[i] * mix) / level
  }
}

/** Turns the jump from the last sample to `first` into a slope. A file made to loop has none, and is not touched. */
function slopeInto(clip: Float32Array, length: number, first: number): void {
  const last = clip.length - 1
  const jump = clip[first] - clip[last]
  let natural = 0
  for (let i = 1; i < length; i++) {
    natural = Math.max(natural, Math.abs(clip[first + i] - clip[first + i - 1]), Math.abs(clip[last - i + 1] - clip[last - i]))
  }
  if (Math.abs(jump) <= natural * NATURAL_STEP) return
  for (let i = 0; i < length; i++) clip[last - i] += jump * (1 - i / length) ** 2
}

/** Builds a new buffer with the part of a decoded file between two times, in seconds. A loop goes back to `repeat`. */
export function clipBuffer(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  { start, end, repeat = start }: { start: number; end: number; repeat?: number },
  mode: ClipMode
): AudioBuffer {
  const { sampleRate, numberOfChannels, length } = buffer
  const first = Math.min(Math.round(start * sampleRate), length - 1)
  const last = Math.min(Math.max(Math.round(end * sampleRate), first + 1), length)
  const again = Math.min(Math.max(Math.round(repeat * sampleRate), first), last - 1)
  const clip = ctx.createBuffer(numberOfChannels, last - first, sampleRate)
  for (let channel = 0; channel < numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel)
    const cut =
      mode === 'loop'
        ? cutLoop(samples, first, last, Math.round(SEAM_BLEND * sampleRate), again)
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
