import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { app } from 'electron'
import { createAcoustics } from '../../src/shared/acoustics.js'
import { createWhisperPlayer } from './whisper-player.js'
import { createSynth } from './whisper-synth.js'

/** The folder name that Foundry VTT asks for: the id of the module. */
export const VTT_MODULE_ID = 'tenebrisona-vtt'

/** In the installed app it is next to the resources; in development, in the repository. */
const sourceFolder = () =>
  app.isPackaged ? join(process.resourcesPath, 'foundry-tenebrisona') : join(app.getAppPath(), 'integrations', 'foundry-tenebrisona')

function manifestOf(folder: string): { id?: unknown; version?: unknown } {
  try {
    return JSON.parse(readFileSync(join(folder, 'module.json'), 'utf8')) as { id?: unknown; version?: unknown }
  } catch {
    return {}
  }
}

/** Of the module that this app writes. Undefined when the copy of the app is damaged. */
export function vttModuleVersion(): string | undefined {
  const { version } = manifestOf(sourceFolder())
  return typeof version === 'string' ? version : undefined
}

/** Where Foundry VTT keeps its modules when nobody chose another folder. Undefined when it is not there. */
export function findFoundryModules(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env, home = homedir()): string | undefined {
  const parent = {
    win32: env.LOCALAPPDATA,
    darwin: join(home, 'Library', 'Application Support')
  }[platform as string] ?? (platform === 'win32' ? undefined : env.XDG_DATA_HOME || join(home, '.local', 'share'))
  if (!parent) return undefined
  const folder = join(parent, 'FoundryVTT', 'Data', 'modules')
  return existsSync(folder) ? folder : undefined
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
    if (manifestOf(folder).id !== VTT_MODULE_ID) return null
    rmSync(folder, { recursive: true })
  }
  // In the repository, the tests are next to the scripts
  cpSync(source, folder, { recursive: true, filter: (path) => !basename(path).includes('.test.') })
  writeFileSync(join(folder, 'scripts', 'player.mjs'), playerScript())
  return folder
}
