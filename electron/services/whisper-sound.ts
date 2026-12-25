import { drawShot, filterStages, levelOf, placed, speedOf, volumeOf } from '../../src/shared/asset-shape.js'
import type { AssetSound } from '../../src/shared/asset-sound.js'
import type { WhisperCue } from '../../src/shared/types/whisper.types.js'
import type { PhoneShape } from './whisper-protocol.js'

/** A cue that is a file of this computer. */
export type FileCue = Extract<WhisperCue, { kind: 'asset' | 'app_stinger' }>
export const isFileCue = (cue: WhisperCue): cue is FileCue => cue.kind === 'asset' || cue.kind === 'app_stinger'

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
