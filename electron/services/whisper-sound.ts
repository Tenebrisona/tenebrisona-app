import { statSync } from 'node:fs'
import { APP_STINGERS } from '../../src/shared/app-stingers.js'
import { NO_DRAW, drawShot, filterStages, levelOf, moved, placed, speedOf, volumeOf } from '../../src/shared/asset-shape.js'
import { shotTrajectory } from '../../src/shared/spatial.js'
import type { TrajectoryPoint } from '../../src/shared/spatial.js'
import { DEFAULT_ASSET_SOUND } from '../../src/shared/asset-sound.js'
import { MAX_STING_SECONDS } from '../../src/shared/psychological.js'
import type { AssetSound } from '../../src/shared/asset-sound.js'
import type { BoutKind } from '../../src/shared/types/sanity.types.js'
import type { WhisperCue } from '../../src/shared/types/whisper.types.js'
import { codeOf } from './whisper-protocol.js'
import type { PhoneFile, PhoneShape } from './whisper-protocol.js'

/** A cue that can be a file of this computer. Only the test of the headphones never is. */
export type FileCue = Exclude<WhisperCue, { kind: 'test' }>
const isFileCue = (cue: WhisperCue): cue is FileCue => cue.kind !== 'test'

/** What another device needs to play a file as the app does. */
export interface WhisperSound {
  filePath: string
  startMs: number
  /** Null for the end of the file. */
  endMs: number | null
  volume: number
  sound: AssetSound
}

/** To a tenth of a millimeter, which nobody hears, so that a cue stays short. */
const round = (value: number) => Math.round(value * 10_000) / 10_000

function trajectoryOf({ spatial_path, spatial_depth, spatial_speed, way }: ReturnType<typeof placed<AssetSound>>): TrajectoryPoint[] | null {
  if (spatial_path === 'off') return null
  return shotTrajectory(spatial_path, { depth: spatial_depth, speed: spatial_speed, ...way }).map(({ x, y, z, airCutoffHz, gainCompensation }) =>
    ({ x: round(x), y: round(y), z: round(z), airCutoffHz: Math.round(airCutoffHz), gainCompensation: round(gainCompensation) }))
}

/** The numbers of one playback. With the draw of the cue, they are the ones that the table hears. */
export function shapeOf({ volume, sound: saved }: WhisperSound, cue: FileCue): PhoneShape {
  const { draw = drawShot(Math.random), motion, volume: chosen } = { volume: undefined, motion: undefined, draw: undefined, ...cue }
  const sound = moved(saved, motion)
  const shape = placed(sound, draw)
  const { filter_type, filter_hz, pan, fade_in_ms, fade_out_ms, room_mix, vintage, spatial_path } = shape
  const { volume_jitter_db } = sound
  const level = chosen === undefined ? volumeOf({ volume, volume_jitter_db }, draw) : chosen * volumeOf({ volume: 1, volume_jitter_db }, draw)
  return {
    volume: level * levelOf({ filter_type, pan, spatial_path }), playbackRate: speedOf(sound, draw),
    filterType: filter_type, filterHz: filter_hz, filterQs: filterStages(filter_type), pan,
    fadeInMs: fade_in_ms, fadeOutMs: fade_out_ms, room: room_mix, vintage, trajectory: trajectoryOf(shape)
  }
}

/** The sound that a phone makes in the place of a sting of the app. */
function burstOf({ stingerId, seconds, motion, draw }: Extract<WhisperCue, { kind: 'app_stinger' }>): Extract<WhisperCue, { kind: 'bout' }> {
  const { pool_id } = APP_STINGERS[stingerId]
  return { kind: 'bout', bout: pool_id as BoutKind, seconds, motion, draw }
}

function burstTrajectory({ motion, draw = NO_DRAW }: Extract<WhisperCue, { kind: 'bout' }>): { trajectory?: TrajectoryPoint[] } {
  const trajectory = motion && trajectoryOf(placed(moved(DEFAULT_ASSET_SOUND, motion), draw))
  return trajectory ? { trajectory } : {}
}

export interface PreparedCue {
  file: { cue: FileCue; bytes: number; playback: Omit<PhoneFile, 'ticket'> } | null
  /** Also what is played in the place of a file that could not be read. */
  code: { code: string; seconds?: number; trajectory?: TrajectoryPoint[] } | null
}

/** The file as this cue plays it. One of a bout, the only one with a draw, is cut as at the table, where its way around the head ends. */
function playbackOf(sound: WhisperSound, cue: FileCue): Omit<PhoneFile, 'ticket'> {
  const { startMs, endMs } = sound
  const shape = shapeOf(sound, cue)
  const isCut = 'draw' in cue && cue.draw !== undefined && shape.trajectory !== null
  return { startMs, endMs: isCut ? Math.min(endMs ?? Infinity, startMs + MAX_STING_SECONDS * 1000) : endMs, ...shape }
}

/** Everything of a cue but the way to its file. Null when it has nothing to play. */
export function prepareCue(cue: WhisperCue, findSound: (cue: FileCue) => WhisperSound | null, maxBytes: number): PreparedCue | null {
  const found = isFileCue(cue) ? findSound(cue) : null
  const info = found && statSync(found.filePath, { throwIfNoEntry: false })
  const bytes = info?.isFile() ? info.size : Infinity
  const sound = bytes <= maxBytes ? found : null
  if (cue.kind === 'asset' && !sound) return null
  const spoken = cue.kind === 'asset' ? null : cue.kind === 'app_stinger' ? burstOf(cue) : cue
  return {
    file: sound && isFileCue(cue) ? { cue, bytes, playback: playbackOf(sound, cue) } : null,
    code: spoken && { code: codeOf(spoken), ...(spoken.kind === 'bout' && { seconds: spoken.seconds, ...burstTrajectory(spoken) }) }
  }
}
