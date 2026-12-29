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
interface Manifest { id: string; esmodules: string[]; styles: string[]; languages: { path: string }[]; templates?: string[] }
const pathsOf = ({ esmodules, styles, languages, templates = [] }: Manifest) => [...esmodules, ...styles, ...languages.map(({ path }) => path), ...templates]
const readJson = (...path: string[]) => JSON.parse(readFileSync(join(...path), 'utf8')) as Record<string, unknown>

it('writes a module that Foundry VTT can load', () => {
  const folder = writeVttModule(parent)!
  expect(folder).toBe(join(parent, VTT_MODULE_ID))
  const manifest = readJson(folder, 'module.json') as unknown as Manifest
  expect(manifest.id).toBe(VTT_MODULE_ID)
  const paths = pathsOf(manifest)
  expect(paths.length).toBeGreaterThanOrEqual(4)
  for (const path of paths) expect(existsSync(join(folder, path)), path).toBe(true)
  // Everything that a script imports, or a template that it names, is there too
  const scripts = readdirSync(join(folder, 'scripts'))
  expect(scripts).toContain('player.mjs')
  expect(scripts.filter((name) => name.includes('.test.'))).toEqual([])
  for (const name of scripts) {
    const code = readFileSync(join(folder, 'scripts', name), 'utf8')
    for (const [, path] of code.matchAll(/(?:from|import\()\s*'(\.[^']+)'/g)) expect(existsSync(join(folder, 'scripts', path)), `${name}: ${path}`).toBe(true)
    for (const [, path] of code.matchAll(/modules\/tenebrisona-vtt\/([\w/.-]+)/g)) expect(existsSync(join(folder, path)), `${name}: ${path}`).toBe(true)
  }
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
  const [english, portuguese] = ['en', 'pt-BR'].map((language) => keysOf(readJson(source, 'lang', `${language}.json`)))
  expect(english.sort()).toEqual(portuguese.sort())
  // And has the words that its scripts ask for by their whole key
  const known = new Set(english)
  for (const name of readdirSync(join(source, 'scripts')).filter((name) => !name.includes('.test.'))) {
    const code = readFileSync(join(source, 'scripts', name), 'utf8')
    for (const [, key] of code.matchAll(/\btext\('([\w.]+)'/g)) expect(known.has(`.TENEBRISONA.${key}`), `${name}: ${key}`).toBe(true)
    for (const [, key] of code.matchAll(/'(TENEBRISONA(?:\.\w+){2,})'/g)) expect(known.has(`.${key}`), `${name}: ${key}`).toBe(true)
  }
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
  expect(packed).toEqual(expect.arrayContaining(pathsOf(readJson(REPOSITORY, resource.from, 'module.json') as unknown as Manifest)))
  expect(resource.filter).toEqual(expect.arrayContaining(['module.json', 'README*.md', 'scripts/*.mjs', '!scripts/*.test.*', 'styles/*.css', 'templates/**/*.hbs', 'lang/*.json']))
})
