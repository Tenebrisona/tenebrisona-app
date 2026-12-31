import { app } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { APP_STINGER_IDS } from '../../src/shared/app-stingers.js'
import type { AppStingerId } from '../../src/shared/app-stingers.js'
import { CHASE_RECORDING_IDS } from '../../src/shared/native-recordings.js'
import type { RecordingId } from '../../src/shared/native-recordings.js'
import { NATIVE_SOUND_IDS } from '../../src/shared/native-sounds.js'
import type { AppRecordings } from '../../src/shared/types/ipc.js'
import type { WhisperSynth } from '../../src/shared/types/whisper.types.js'

/**
 * The recordings are not in the repository: a copy without them plays the synthesizers.
 * From the source, TENEBRISONA_NATIVE_SOUNDS picks another folder, and one that does not exist means none.
 */
function find(...path: string[]): string | null {
  const chosen = app.isPackaged ? undefined : process.env.TENEBRISONA_NATIVE_SOUNDS
  const audio = app.isPackaged ? join(process.resourcesPath, 'audio') : join(app.getAppPath(), 'resources', 'audio')
  const file = join(chosen || join(audio, 'native'), ...path)
  return existsSync(file) ? file : null
}

export const findNativeRecording = (id: RecordingId): string | null => find(`${id}.ogg`)
export const findAppStinger = (id: AppStingerId): string | null => find('stingers', `${id}.ogg`)

/** What a phone plays when the Keeper sends one of these by hand. */
export const findPhoneRecording = (id: WhisperSynth): string | null => find('phone', `${id}.ogg`)

export const listNativeRecordings = (): AppRecordings => ({
  slots: NATIVE_SOUND_IDS.filter((id) => findNativeRecording(id) !== null),
  chases: CHASE_RECORDING_IDS.filter((id) => findNativeRecording(id) !== null),
  stingers: APP_STINGER_IDS.filter((id) => findAppStinger(id) !== null)
})
