import { statSync } from 'node:fs'
import { APP_STINGERS } from '../../src/shared/app-stingers.js'
import { drawShot, filterStages, levelOf, placed, speedOf, volumeOf } from '../../src/shared/asset-shape.js'
import type { AssetSound } from '../../src/shared/asset-sound.js'
import type { BoutKind } from '../../src/shared/types/sanity.types.js'
import type { WhisperCue } from '../../src/shared/types/whisper.types.js'
import { codeOf } from './whisper-protocol.js'
import type { PhoneFile, PhoneShape } from './whisper-protocol.js'

/** A cue that is a file of this computer. */
export type FileCue = Extract<WhisperCue, { kind: 'asset' | 'app_stinger' }>
const isFileCue = (cue: WhisperCue): cue is FileCue => cue.kind === 'asset' || cue.kind === 'app_stinger'

/** What another device needs to play a file as the app does. */
export interface WhisperSound {
  filePath: string
  startMs: number
  /** Null for the end of the file. */
  endMs: number | null
  volume: number
  sound: AssetSound
}

/** The numbers of one playback. With the draw of the cue, they are the ones that the table hears. */
export function shapeOf({ volume, sound }: WhisperSound, cue: FileCue): PhoneShape {
  const draw = cue.draw ?? drawShot(Math.random)
  const { filter_type, filter_hz, pan, fade_in_ms, fade_out_ms, room_mix, vintage } = placed(sound, draw)
  const { volume_jitter_db } = sound
  const level = cue.volume === undefined ? volumeOf({ volume, volume_jitter_db }, draw) : cue.volume * volumeOf({ volume: 1, volume_jitter_db }, draw)
  return {
    volume: level * levelOf({ filter_type, pan }), playbackRate: speedOf(sound, draw),
    filterType: filter_type, filterHz: filter_hz, filterQs: filterStages(filter_type), pan,
    fadeInMs: fade_in_ms, fadeOutMs: fade_out_ms, room: room_mix, vintage
  }
}

/** The sound that a phone makes in the place of a sting of the app. */
function burstOf({ stingerId, seconds }: Extract<WhisperCue, { kind: 'app_stinger' }>): Extract<WhisperCue, { kind: 'bout' }> {
  const { pool_id } = APP_STINGERS[stingerId]
  return { kind: 'bout', bout: pool_id as BoutKind, seconds }
}

export interface PreparedCue {
  file: { cue: FileCue; bytes: number; playback: Omit<PhoneFile, 'ticket'> } | null
  /** Also what is played in the place of a sting that could not be read. */
  code: { code: string; seconds?: number } | null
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
    file: sound && isFileCue(cue) ? { cue, bytes, playback: { startMs: sound.startMs, endMs: sound.endMs, ...shapeOf(sound, cue) } } : null,
    code: spoken && { code: codeOf(spoken), ...(spoken.kind === 'bout' && { seconds: spoken.seconds }) }
  }
}
