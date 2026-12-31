/** Stops an installer that would leave without the menu music or without one of the recordings. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { APP_STINGERS } from '../../src/shared/app-stingers.ts'
import { CHASE_RECORDINGS, NATIVE_RECORDINGS, PHONE_RECORDINGS } from '../../src/shared/native-recordings.ts'

const folder = join(import.meta.dirname, '..', '..', 'resources', 'audio')
const files = [
  'menu-theme.ogg',
  ...Object.keys({ ...NATIVE_RECORDINGS, ...CHASE_RECORDINGS }).map((id) => `native/${id}.ogg`),
  ...Object.keys(PHONE_RECORDINGS).map((id) => `native/phone/${id}.ogg`),
  ...Object.keys(APP_STINGERS).map((id) => `native/stingers/${id}.ogg`)
]
const missing = files.filter((file) => !existsSync(join(folder, file)))
if (missing.length) {
  console.error(`::error::Missing in resources/audio: ${missing.join(', ')}`)
  process.exitCode = 1
} else console.log(`All the ${files.length} audio files are in resources/audio.`)
