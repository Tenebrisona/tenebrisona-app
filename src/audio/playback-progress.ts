import { AudioEngine } from './AudioEngine'
import type { ReadPosition } from './AssetSource'

interface Playhead {
  /** Null until it is heard. */
  read: ReadPosition | null
  speed: number
  /** Time of the AudioContext; Infinity for a loop, or while it is not known. */
  endsAt: number
}

/** From 0 to 1. Something without a length is already over. */
export const shareOf = (done: number, total: number) => (total > 0 ? Math.min(1, Math.max(0, done / total)) : 1)

/**
 * How far a sound is, from 0 to 1: on its way to the end or, for a loop, inside the pass that is heard. An
 * introduction is a pass of its own. Null while it loads, or while nobody knows how long the file is.
 */
export function progressOf({ read, speed, endsAt }: Playhead, { lead = 0, repeats = endsAt === Infinity } = {}): number | null {
  if (!read) return null
  const position = read()
  const { start, end, repeat } = read.range()
  if (!repeats) {
    // From the place in the file, and not from the clock: it may have started in the middle
    const played = Math.max(0, position - start) / speed
    return shareOf(played, played + Math.max(0, endsAt - lead - AudioEngine.currentTime))
  }
  if (!Number.isFinite(end)) return null
  return position < repeat ? shareOf(position - start, repeat - start) : shareOf(position - repeat, end - repeat)
}
