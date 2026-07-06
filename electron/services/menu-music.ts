import { app } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'

const FILE_NAMES = ['menu-theme.ogg', 'menu-theme.mp3']

/**
 * The music has an owner, so it is not in the repository: a copy without the file has a silent menu.
 * From the source, TENEBRISONA_MENU_MUSIC picks another file, and a path that does not exist means none.
 */
export function findMenuMusic(): string | null {
  const chosen = app.isPackaged ? undefined : process.env.TENEBRISONA_MENU_MUSIC
  const folder = app.isPackaged ? join(process.resourcesPath, 'audio') : join(app.getAppPath(), 'resources', 'audio')
  const paths = chosen ? [chosen] : FILE_NAMES.map((name) => join(folder, name))
  return paths.find((path) => existsSync(path)) ?? null
}
