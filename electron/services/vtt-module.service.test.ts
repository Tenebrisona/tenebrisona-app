import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, matchesGlob, relative } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const REPOSITORY = join(import.meta.dirname, '..', '..')
vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => join(import.meta.dirname, '..', '..') } }))
const { VTT_MODULE_ID, findFoundryModules, vttModuleVersion, writeVttModule } = await import('./vtt-module.service.js')

let parent: string
beforeEach(() => { parent = mkdtempSync(join(tmpdir(), 'tenebrisona-module-')) })
afterEach(() => rmSync(parent, { recursive: true, force: true }))
const readJson = (...path: string[]) => JSON.parse(readFileSync(join(...path), 'utf8')) as Record<string, unknown>

it('writes a module that Foundry VTT can load', () => {
  const folder = writeVttModule(parent)!
  expect(folder).toBe(join(parent, VTT_MODULE_ID))
  const manifest = readJson(folder, 'module.json') as { id: string; esmodules: string[]; styles: string[]; languages: { path: string }[] }
  expect(manifest.id).toBe(VTT_MODULE_ID)
  for (const path of [...manifest.esmodules, ...manifest.styles, ...manifest.languages.map(({ path }) => path)]) expect(existsSync(join(folder, path)), path).toBe(true)
  expect(readdirSync(join(folder, 'scripts')).sort()).toEqual(['connection.mjs', 'cues.mjs', 'dom.mjs', 'hud.mjs', 'logic.mjs', 'main.mjs', 'player.mjs', 'scenes.mjs', 'whispers.mjs'])
})

it('takes the place of an older copy, and of nothing else', () => {
  const folder = writeVttModule(parent)!
  writeFileSync(join(folder, 'old.mjs'), '')
  expect(writeVttModule(parent)).toBe(folder)
  expect(existsSync(join(folder, 'old.mjs'))).toBe(false)

  rmSync(folder, { recursive: true })
  mkdirSync(folder)
  writeFileSync(join(folder, 'mine.txt'), 'keep')
  expect(writeVttModule(parent)).toBeNull()
  expect(readFileSync(join(folder, 'mine.txt'), 'utf8')).toBe('keep')
})

it('knows its version, and speaks both languages', () => {
  const source = join(REPOSITORY, 'integrations', 'foundry-tenebrisona')
  expect(vttModuleVersion()).toBe(readJson(source, 'module.json').version)
  const keysOf = (value: unknown, path = ''): string[] =>
    typeof value === 'string' ? [path] : Object.entries(value as object).flatMap(([key, inner]) => keysOf(inner, `${path}.${key}`))
  expect(keysOf(readJson(source, 'lang', 'en.json')).sort()).toEqual(keysOf(readJson(source, 'lang', 'pt-BR.json')).sort())
})

it('finds the modules of Foundry VTT where each system keeps them, or nothing', () => {
  const places = [
    ['win32', { LOCALAPPDATA: parent }, []], ['darwin', {}, ['Library', 'Application Support']],
    ['linux', {}, ['.local', 'share']], ['linux', { XDG_DATA_HOME: join(parent, 'xdg') }, ['xdg']]
  ] as const
  for (const [platform, env, path] of places) {
    const folder = join(parent, ...path, 'FoundryVTT', 'Data', 'modules')
    expect(findFoundryModules(platform, env, parent)).toBeUndefined()
    mkdirSync(folder, { recursive: true })
    expect(findFoundryModules(platform, env, parent)).toBe(folder)
  }
  expect(findFoundryModules('win32', {}, parent)).toBeUndefined()
})

it('goes with the installed app, to where it is looked for', () => {
  const { extraResources } = readJson(REPOSITORY, 'electron-builder.json') as { extraResources: { from: string; to: string; filter: string[] }[] }
  const resource = extraResources.find(({ from }) => from === 'integrations/foundry-tenebrisona')!
  expect(resource.to).toBe('foundry-tenebrisona')
  // The whole module but its tests: a folder that the filter forgets is only missed in the installed app
  const files = readdirSync(join(REPOSITORY, resource.from), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(join(REPOSITORY, resource.from), join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
  const packed = files.filter((path) => resource.filter.reduce((kept, rule) =>
    rule.startsWith('!') ? kept && !matchesGlob(path, rule.slice(1)) : kept || matchesGlob(path, rule), false))
  expect(packed).toEqual(files.filter((path) => !path.includes('.test.')))
})
