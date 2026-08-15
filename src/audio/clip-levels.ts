const WINDOW_SECONDS = 0.4
/** The window moves by a quarter of itself. */
const STEPS = 4

export interface ClipLevels {
  /** The loudest sample. */
  peak: number
  /** The RMS of the loudest 0.4 s: how loud the file is heard, whatever its peaks. */
  rms: number
}

const known = new WeakMap<AudioBuffer, ClipLevels>()

/** Reads the whole clip once, so that a long one is not read again at every start. */
export function levelsOf(clip: AudioBuffer): ClipLevels {
  const old = known.get(clip)
  if (old) return old
  const { length, numberOfChannels } = clip
  const step = Math.max(1, Math.round((WINDOW_SECONDS / STEPS) * clip.sampleRate))
  const energies = new Float64Array(Math.ceil(length / step))
  let peak = 0
  for (let channel = 0; channel < numberOfChannels; channel++) {
    const samples = clip.getChannelData(channel)
    for (let block = 0; block < energies.length; block++) {
      const end = Math.min(length, (block + 1) * step)
      let energy = 0
      for (let i = block * step; i < end; i++) {
        const power = samples[i] * samples[i]
        energy += power
        if (power > peak) peak = power
      }
      energies[block] += energy
    }
  }

  let loudest = 0
  for (let first = 0; first <= Math.max(0, energies.length - STEPS); first++) {
    let energy = 0
    for (const block of energies.subarray(first, first + STEPS)) energy += block
    loudest = Math.max(loudest, energy)
  }
  // The average of the channels: a mono file is as loud as the same one in stereo
  const count = Math.min(length, step * STEPS) * numberOfChannels
  const levels = { peak: Math.sqrt(peak), rms: Math.sqrt(loudest / Math.max(1, count)) }
  known.set(clip, levels)
  return levels
}
