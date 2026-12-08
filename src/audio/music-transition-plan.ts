import { heardHarmony, relateKeys, TEMPO_TOLERANCE, tempoDistance } from '../shared/harmony'
import type { TimeSignature } from '../shared/asset-metadata'
import type { Asset } from '../shared/types/investigation.types'

/** The Keeper never waits longer than this for the beat. */
export const MAX_WAIT_SECONDS = 1.25
/** From one music to the next, when neither a scene nor the sounds themselves say how long. */
export const DEFAULT_SECONDS = 2
/** Two tempos this close can play at the same one: less than 0.7 of a semitone. */
const GLIDE_TOLERANCE = 0.04
/** Bars that the new music takes to go back to its own tempo. */
const GLIDE_BARS = 2
/** The shortest overlap that does not click. */
const MIN_SECONDS = 0.05

/** Beats in a bar. In 6/8 the beat is a dotted quarter, the one that a foot follows. */
const BEATS: Readonly<Record<TimeSignature, number>> = { '4/4': 4, '3/4': 3, '5/4': 5, '6/8': 2, free: 4 }

export type HarmonicBridge = 'harmonic' | 'shadow_veil' | 'neutral'

/** The first beat is on the start of the cut or, when that is silent, on the first sound. */
export type Rhythm = Pick<Asset, 'bpm' | 'time_signature' | 'start_ms' | 'first_sound_ms'>

/** In seconds of the file. */
const firstBeatOf = ({ start_ms, first_sound_ms }: Rhythm) => Math.max(start_ms, first_sound_ms ?? 0) / 1000

interface Grid {
  /** Seconds of the file. */
  beat: number
  bar: number
}

function gridOf({ bpm, time_signature }: Pick<Rhythm, 'bpm' | 'time_signature'>): Grid | null {
  if (bpm === null || time_signature === 'free') return null
  const beat = 60 / bpm
  return { beat, bar: beat * BEATS[time_signature ?? '4/4'] }
}

/** Seconds from now to the first multiple of `unit` that is at least `earliest` away. */
function waitFor(unit: number, elapsed: number, speed: number, earliest: number): number {
  // On the beat is on time, whatever the rounding
  const count = Math.ceil((elapsed + earliest * speed) / unit - 1e-6)
  return Math.max(earliest, (count * unit - elapsed) / speed)
}

export interface Quantized {
  /** Seconds from now. */
  wait: number
  on: 'bar' | 'beat' | 'now'
}

/**
 * When a change asked by hand is heard: on the next bar or, when it is far, on the next beat. Never later
 * than MAX_WAIT_SECONDS. `position` is in seconds of the file, and `earliest` is what the source needs to start.
 */
export function quantizeTransition(outgoing: Rhythm, position: number, speed = 1, earliest = 0): Quantized {
  const grid = gridOf(outgoing)
  if (grid) {
    const elapsed = position - firstBeatOf(outgoing)
    for (const on of ['bar', 'beat'] as const) {
      const wait = waitFor(grid[on], elapsed, speed, earliest)
      if (wait <= MAX_WAIT_SECONDS) return { wait, on }
    }
  }
  return { wait: 0, on: 'now' }
}

/** How long before the end of a track the next one comes in: the whole bars, or beats, closest to the crossfade. */
export function leadSeconds(outgoing: Pick<Rhythm, 'bpm' | 'time_signature'>, crossfadeMs: number, speed = 1): number {
  const wanted = crossfadeMs / 1000
  const grid = gridOf(outgoing)
  if (!grid || wanted <= 0) return Math.max(0, wanted)
  const unit = unitFor(grid, wanted * speed)
  return (Math.max(1, Math.round((wanted * speed) / unit)) * unit) / speed
}

/** A crossfade much shorter than a bar goes by the beat. */
const unitFor = ({ beat, bar }: Grid, seconds: number) => (seconds >= bar / 2 ? bar : beat)

/** The entrance closest to `lead` before the end that is on the grid of the track. */
function waitForEnd(outgoing: Rhythm, position: number, speed: number, remaining: number, lead: number, earliest: number): number {
  const latest = Math.max(earliest, remaining - MIN_SECONDS)
  const ideal = Math.min(Math.max(remaining - lead, earliest), latest)
  const grid = gridOf(outgoing)
  if (!grid) return ideal
  const elapsed = position - firstBeatOf(outgoing)
  // The lead is in whole bars or beats already
  const unit = unitFor(grid, lead * speed)
  const at = (count: number) => (count * unit - elapsed) / speed
  const nearest = Math.round((elapsed + ideal * speed) / unit)
  const fits = [nearest, nearest + 1, nearest - 1].map(at).find((wait) => wait >= earliest - 1e-6 && wait <= latest)
  return fits === undefined ? ideal : Math.max(0, fits)
}

type Harmony = Pick<Asset, 'bpm' | 'key'>

/** How two musics meet, from the keys and tempos that are heard. */
export function classifyHarmonicBridge(outgoing: Harmony, incoming: Harmony): HarmonicBridge {
  if (!outgoing.key || !incoming.key) return 'neutral'
  if (relateKeys(outgoing.key, incoming.key) === null) return 'shadow_veil'
  const isFar = outgoing.bpm !== null && incoming.bpm !== null && tempoDistance(outgoing.bpm, incoming.bpm) > TEMPO_TOLERANCE
  return isFar ? 'shadow_veil' : 'harmonic'
}

/** What to multiply the speed of `incoming` by, for both to have one tempo. 1 when they are too far, or not known. */
export function matchTempo(outgoing: Harmony, incoming: Harmony): number {
  if (outgoing.bpm === null || incoming.bpm === null || tempoDistance(incoming.bpm, outgoing.bpm) > GLIDE_TOLERANCE) return 1
  const octaves = Math.log2(outgoing.bpm / incoming.bpm)
  // Half and double already go together
  return 2 ** (octaves - Math.max(-1, Math.min(1, Math.round(octaves))))
}

/** One cutoff that moves. The times are fractions of the transition. */
export interface Sweep {
  from: number
  to: number
  start: number
  end: number
}

export interface BridgeShape {
  /** When the new music starts to rise. The old one falls from the beginning to the end. */
  rise: number
  outgoing: Sweep | null
  incoming: Sweep | null
}

export const OPEN_HZ = 18_000

/** The veil: the old music is only a shadow, without the notes that would clash, before the new one shows its own. */
export const BRIDGE_SHAPES: Readonly<Record<HarmonicBridge, BridgeShape>> = {
  harmonic: { rise: 0, outgoing: null, incoming: null },
  shadow_veil: { rise: 0.25, outgoing: { from: OPEN_HZ, to: 260, start: 0, end: 0.5 }, incoming: { from: 550, to: OPEN_HZ, start: 0.5, end: 1 } },
  neutral: { rise: 0, outgoing: { from: OPEN_HZ, to: 900, start: 0.5, end: 1 }, incoming: null }
}

type Track = Rhythm & Harmony & Pick<Asset, 'type' | 'pitch_semitones' | 'fade_in_ms' | 'fade_out_ms'>

export interface TransitionRequest {
  outgoing: Track
  incoming: Track
  /** Of `outgoing`, in seconds of its file. */
  position: number
  /** Of `outgoing`, against its file. */
  speed: number
  /** Seconds that `outgoing` still has. Infinity for a loop. */
  remaining?: number
  /** Seconds before the end of `outgoing`, when that is what brings the change. Left out, the Keeper asked for it. */
  lead?: number
  /** How long the change takes. Left out, the fades of the two sounds tell. */
  seconds?: number
  /** False starts at once, at the speed of the music. */
  sync?: boolean
  /** Seconds that the source needs before it can be heard. */
  earliest?: number
}

export interface TransitionPlan {
  /** Seconds from now to the first sample of the new music. */
  wait: number
  seconds: number
  bridge: HarmonicBridge
  /** Over the speed of the new music, while both are heard. */
  speedRatio: number
  /** Then it takes this long to go back to its own. */
  glideSeconds: number
}

/** Decides a change of music. Nothing here knows about audio nodes. */
export function planMusicTransition(request: TransitionRequest): TransitionPlan {
  const { outgoing, incoming, position, speed, remaining = Infinity, lead, seconds, sync = true, earliest = 0 } = request
  const wait = lead !== undefined && remaining !== Infinity
    ? waitForEnd(outgoing, position, speed, remaining, lead, earliest)
    : sync ? quantizeTransition(outgoing, position, speed, earliest).wait : 0
  const wanted = lead !== undefined ? remaining - wait : (seconds ?? (Math.max(outgoing.fade_out_ms, incoming.fade_in_ms) / 1000 || DEFAULT_SECONDS))
  const [from, to] = [heardHarmony(outgoing), heardHarmony(incoming)]
  // The key and the beat of an ambience are not what is heard in it
  const isMusic = outgoing.type === 'music' && incoming.type === 'music'
  const bridge = isMusic ? classifyHarmonicBridge(from, to) : 'harmonic'
  const speedRatio = isMusic && sync && bridge === 'harmonic' ? matchTempo(from, to) : 1
  const grid = gridOf({ bpm: to.bpm, time_signature: incoming.time_signature })
  return {
    wait,
    seconds: Math.max(MIN_SECONDS, Math.min(wanted === Infinity ? DEFAULT_SECONDS : wanted, remaining - wait)),
    bridge,
    speedRatio,
    glideSeconds: grid ? GLIDE_BARS * grid.bar : 0
  }
}
