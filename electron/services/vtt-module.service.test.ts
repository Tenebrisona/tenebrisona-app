import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const REPOSITORY = join(import.meta.dirname, '..', '..')
vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => join(import.meta.dirname, '..', '..') } }))
const { VTT_MODULE_ID, writeVttModule } = await import('./vtt-module.service.js')

let parent: string
beforeEach(() => { parent = mkdtempSync(join(tmpdir(), 'tenebrisona-module-')) })
afterEach(() => rmSync(parent, { recursive: true, force: true }))
const readJson = (...path: string[]) => JSON.parse(readFileSync(join(...path), 'utf8')) as Record<string, unknown>

it('writes a module that Foundry VTT can load', () => {
  const folder = writeVttModule(parent)!
  expect(folder).toBe(join(parent, VTT_MODULE_ID))
  const manifest = readJson(folder, 'module.json') as { id: string; esmodules: string[]; languages: { path: string }[] }
  expect(manifest.id).toBe(VTT_MODULE_ID)
  for (const path of [...manifest.esmodules, ...manifest.languages.map(({ path }) => path)]) expect(existsSync(join(folder, path)), path).toBe(true)
  expect(readdirSync(join(folder, 'scripts')).sort()).toEqual(['connection.mjs', 'logic.mjs', 'main.mjs', 'player.mjs', 'whispers.mjs'])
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

it('goes with the installed app, to where it is looked for', () => {
  const { extraResources } = readJson(REPOSITORY, 'electron-builder.json') as { extraResources: { from: string; to: string }[] }
  expect(extraResources).toContainEqual(expect.objectContaining({ from: 'integrations/foundry-tenebrisona', to: 'foundry-tenebrisona' }))
})
