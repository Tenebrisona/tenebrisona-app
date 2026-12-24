import { app } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { NATIVE_RECORDINGS } from '../../src/shared/native-recordings.js'
import { NATIVE_SOUND_IDS } from '../../src/shared/native-sounds.js'
import type { NativeSoundId } from '../../src/shared/native-sounds.js'

/**
 * The recordings are not in the repository: a copy without them plays the synthesizers.
 * From the source, TENEBRISONA_NATIVE_SOUNDS picks another folder, and one that does not exist means none.
 */
export function findNativeRecording(id: NativeSoundId): string | null {
  if (!NATIVE_RECORDINGS[id]) return null
  const chosen = app.isPackaged ? undefined : process.env.TENEBRISONA_NATIVE_SOUNDS
  const audio = app.isPackaged ? join(process.resourcesPath, 'audio') : join(app.getAppPath(), 'resources', 'audio')
  const path = join(chosen || join(audio, 'native'), `${id}.ogg`)
  return existsSync(path) ? path : null
}

export const listNativeRecordings = (): NativeSoundId[] => NATIVE_SOUND_IDS.filter((id) => findNativeRecording(id) !== null)
