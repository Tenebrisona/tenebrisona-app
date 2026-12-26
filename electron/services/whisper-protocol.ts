/**
 * What the app and the phone say to each other. A curious player can read it all, so the
 * sounds have neutral codes: the table of codes stays here, and never goes to the phone.
 */
import type { TrajectoryPoint } from '../../src/shared/spatial.js'
import type { AssetFilterType } from '../../src/shared/asset-sound.js'
import { BOUT_KINDS } from '../../src/shared/types/sanity.types.js'
import { WHISPER_SYNTHS } from '../../src/shared/types/whisper.types.js'
import type { WhisperCue } from '../../src/shared/types/whisper.types.js'

/** `a1` to `a5` follow WHISPER_SYNTHS, `b1` to `b10` follow BOUT_KINDS, and `c1` is the test. */
export function codeOf(cue: Exclude<WhisperCue, { kind: 'asset' | 'app_stinger' }>): string {
  switch (cue.kind) {
    case 'synth': return `a${WHISPER_SYNTHS.indexOf(cue.synth) + 1}`
    case 'bout': return `b${BOUT_KINDS.indexOf(cue.bout) + 1}`
    case 'test': return 'c1'
  }
}

/** What the app does to a file in this playback, with its draw already in the numbers. */
export interface PhoneShape {
  /** Also with what the filter and the side take from it. */
  volume: number
  playbackRate: number
  filterType: AssetFilterType
  filterHz: number
  /** Of each filter in a row. */
  filterQs: readonly number[]
  pan: number
  fadeInMs: number
  fadeOutMs: number
  room: number
  vintage: number
  /** Where it goes from its start to its end, in equal times. Null for a sound that does not move. Only numbers: the name of the way would tell what comes. */
  trajectory: readonly TrajectoryPoint[] | null
}

export interface PhoneFile extends PhoneShape {
  ticket: string
  startMs: number
  /** Null for the end of the file. */
  endMs: number | null
}

export type ToPhone =
  | { type: 'name'; name: string }
  /** The page itself answers it: a page that the phone froze still has a live connection. */
  | { type: 'ping' }
  | { type: 'cue'; id: string; code: string; seconds?: number; trajectory?: readonly TrajectoryPoint[] }
  /** The code is for a phone that cannot read the file. */
  | { type: 'cue'; id: string; file: PhoneFile; code?: string; seconds?: number; trajectory?: readonly TrajectoryPoint[] }
  | { type: 'stop'; id: string }

export type FromPhone =
  /** The player touched the button, and the sound is on. */
  | { type: 'ready' }
  /** The phone turned the sound off, such as in a call, or the player paused it. */
  | { type: 'suspended' }
  | { type: 'pong' }
  /** The sound started. */
  | { type: 'ack'; id: string }
  | { type: 'failed'; id: string }
  | { type: 'ended'; id: string }

/** The seat was renewed or removed: the phone does not try again. */
export const CLOSE_REVOKED = 4001

/** Null when it is not from the page. */
export function parseFromPhone(text: string): FromPhone | null {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const { type, id } = value as Record<string, unknown>
  if (type === 'ready' || type === 'suspended' || type === 'pong') return { type }
  if ((type === 'ack' || type === 'failed' || type === 'ended') && typeof id === 'string' && id.length <= 64) return { type, id }
  return null
}
