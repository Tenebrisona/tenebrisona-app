import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { createAcoustics } from '../../src/shared/acoustics.js'
import { createWhisperPlayer } from './whisper-player.js'
import { createSynth } from './whisper-synth.js'

/** The folder name that Foundry VTT asks for: the id of the module. */
export const VTT_MODULE_ID = 'tenebrisona-vtt'

/** In the installed app it is next to the resources; in development, in the repository. */
const sourceFolder = () =>
  app.isPackaged ? join(process.resourcesPath, 'foundry-tenebrisona') : join(app.getAppPath(), 'integrations', 'foundry-tenebrisona')

function idOf(folder: string): unknown {
  try {
    return (JSON.parse(readFileSync(join(folder, 'module.json'), 'utf8')) as { id?: unknown }).id
  } catch {
    return undefined
  }
}

/** The same player and the same sounds as in the page of the phones, from the same source. */
const playerScript = () =>
  `export const createWhisperPlayer = ${createWhisperPlayer}\nexport const createSynth = ${createSynth}\nexport const createAcoustics = ${createAcoustics}\n`

/**
 * Writes the module in a folder of its own inside `parent`, and returns it. It only takes
 * the place of an older copy of itself: null when another thing has that name.
 */
export function writeVttModule(parent: string, source = sourceFolder()): string | null {
  const folder = join(parent, VTT_MODULE_ID)
  if (existsSync(folder)) {
    if (idOf(folder) !== VTT_MODULE_ID) return null
    rmSync(folder, { recursive: true })
  }
  // In the repository, the tests are next to the scripts
  cpSync(source, folder, { recursive: true, filter: (path) => !path.endsWith('.test.mjs') })
  writeFileSync(join(folder, 'scripts', 'player.mjs'), playerScript())
  return folder
}
