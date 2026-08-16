import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import { defaultNativeSound, MAX_MANIFEST_LENGTH, NATIVE_SOUND_IDS } from '../../../src/shared/native-sounds.js'
import type { NativeSoundConfig, NativeSoundId } from '../../../src/shared/native-sounds.js'
import type { PackImportResult } from '../../../src/shared/types/ipc.js'

type Handler = (event: unknown, ...args: unknown[]) => unknown
const { handlers, connection, userData, showOpenDialog } = vi.hoisted(() => ({
  handlers: new Map<string, Handler>(),
  connection: {} as { db: Database.Database },
  userData: { path: '' },
  showOpenDialog: vi.fn()
}))

vi.mock('electron', () => ({
  app: { getPath: () => userData.path },
  BrowserWindow: { fromWebContents: () => null },
  dialog: { showOpenDialog },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))
vi.mock('../../services/db/connection.js', () => ({ getDb: () => connection.db }))

const { AssetRepo } = await import('../../services/db/repositories/asset.repo.js')
const { SettingsRepo } = await import('../../services/db/repositories/settings.repo.js')
const { registerNativeSoundHandlers } = await import('./native-sound.ipc.js')
registerNativeSoundHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const getAll = () => invoke('nativeSound:getAll') as NativeSoundConfig[]
const get = (id: NativeSoundId) => getAll().find(({ slot_id }) => slot_id === id)!
const update = (id: unknown, data: unknown) => invoke('nativeSound:update', id, data) as NativeSoundConfig
const DEFAULTS = NATIVE_SOUND_IDS.map(defaultNativeSound)
const rows = () => connection.db.prepare('SELECT COUNT(*) FROM native_sound_configs').pluck().get()

beforeEach(() => {
  showOpenDialog.mockReset()
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
})

describe('nativeSound:update', () => {
  it('starts with every slot at its default, without a row', () => {
    expect(getAll()).toEqual(DEFAULTS)
    expect(rows()).toBe(0)
  })

  it('changes only what was sent, and one parameter at a time', () => {
    update('mythos.level3_heartbeat', { volume: 0.5 })
    update('mythos.level3_heartbeat', { dsp_params: { bpm: 100 } })
    expect(update('mythos.level3_heartbeat', { dsp_params: { echo_seconds: 90 }, enabled: false })).toEqual({
      slot_id: 'mythos.level3_heartbeat', mode: 'synthetic', custom_asset_id: null, volume: 0.5, enabled: false,
      dsp_params: { bpm: 100, drive: 0, echo_seconds: 90 }
    })
    expect(getAll().filter(({ slot_id }) => slot_id !== 'mythos.level3_heartbeat'))
      .toEqual(DEFAULTS.filter(({ slot_id }) => slot_id !== 'mythos.level3_heartbeat'))
  })

  it('refuses unknown slots and parameters, and values out of range', () => {
    const slot = 'mythos.level2_drone'
    for (const id of ['x', '', null, 1, 'constructor']) expect(() => update(id, {})).toThrow('slot_id')
    for (const [data, message] of [
      [null, 'object'], [{ volume: 2.1 }, 'volume'], [{ volume: '1' }, 'volume'], [{ enabled: 1 }, 'enabled'], [{ mode: 'x' }, 'mode'],
      [{ custom_asset_id: '1' }, 'custom_asset_id'], [{ custom_asset_id: 99 }, 'not found'], [{ mode: 'custom' }, 'custom_asset_id'],
      [{ dsp_params: [] }, 'dsp_params'], [{ dsp_params: { bpm: 90 } }, 'no parameter'], [{ dsp_params: { echo_seconds: 0.1 } }, 'echo_seconds'],
      [{ dsp_params: { echo_seconds: 91 } }, 'echo_seconds'], [{ dsp_params: { echo_seconds: null } }, 'echo_seconds']
    ] as const) {
      expect(() => update(slot, data), JSON.stringify(data)).toThrow(message)
    }
    expect(rows()).toBe(0)
  })

  it('uses a sound of the library, and goes back to the synthesizer when it leaves', () => {
    const { id } = AssetRepo.create({ title: 'Drone', type: 'ambience', file_path: '/a.mp3' })
    expect(update('mythos.level2_drone', { mode: 'custom', custom_asset_id: id })).toMatchObject({ mode: 'custom', custom_asset_id: id })
    // Comparing with the synthesizer does not forget the sound
    update('mythos.level2_drone', { mode: 'synthetic' })
    expect(update('mythos.level2_drone', { mode: 'custom' })).toMatchObject({ mode: 'custom', custom_asset_id: id })
    AssetRepo.remove(id)
    expect(get('mythos.level2_drone')).toEqual(defaultNativeSound('mythos.level2_drone'))
    expect(() => update('mythos.level2_drone', { mode: 'custom' })).toThrow('custom_asset_id')
  })

  it('goes back to the synthesizer when the sound is taken away', () => {
    const { id } = AssetRepo.create({ title: 'Drone', type: 'ambience', file_path: '/a.mp3' })
    update('mythos.level2_drone', { mode: 'custom', custom_asset_id: id })
    update('mythos.level2_drone', { custom_asset_id: null })
    expect(connection.db.prepare('SELECT mode, custom_asset_id FROM native_sound_configs').get()).toEqual({ mode: 'synthetic', custom_asset_id: null })
  })

  it('ignores what is stored and cannot be read', () => {
    connection.db.exec(`INSERT INTO native_sound_configs (slot_id, volume, dsp_params_json) VALUES
      ('mythos.level2_drone', 9, '{broken'), ('push.fail_impact', 0.65, '{"silence_seconds":99,"x":1}'), ('old.slot', 1, 'null'), ('push.tension_loop', 1, 'null')`)
    expect(getAll()).toEqual(DEFAULTS)
  })
})

it('resets one slot or all of them, only when told which', () => {
  for (const id of ['mythos.level2_drone', 'push.fail_impact', 'push.success_chord']) update(id, { volume: 0.1 })
  invoke('nativeSound:reset', 'push.fail_impact')
  expect(rows()).toBe(2)
  for (const id of [undefined, null, 'x']) expect(() => invoke('nativeSound:reset', id)).toThrow('slot_id')
  expect(rows()).toBe(2)
  update('mythos.vacuum_hum', { volume: 0.1 })
  invoke('nativeSound:reset', ['mythos.vacuum_hum', 'push.success_chord'])
  expect(rows()).toBe(1)
  expect(() => invoke('nativeSound:reset', ['mythos.level2_drone', 'x'])).toThrow('slot_id')
  expect(rows()).toBe(1)
  expect(invoke('nativeSound:reset', 'all')).toEqual(DEFAULTS)
  expect(rows()).toBe(0)
})

describe('nativeSound:importPack', () => {
  let dir: string
  beforeEach(() => {
    dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'tenebrisona-pack-')))
    userData.path = join(dir, 'data')
    return () => rmSync(dir, { recursive: true, force: true })
  })

  const write = (name: string, content = name) => {
    const path = join(dir, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, content)
    return path
  }
  const CREDIT = { license: 'CC-BY 4.0', source_url: 'https://freesound.org/s/1', author: 'Ana' }
  const entry = (slot_id: string, file: string, more = {}) => ({ slot_id, file, ...CREDIT, ...more })
  const importPath = async (path: string | null) => {
    showOpenDialog.mockResolvedValueOnce({ canceled: path === null, filePaths: path === null ? [] : [path] })
    return await invoke('nativeSound:importPack') as PackImportResult | null
  }
  const importPack = async (...entries: unknown[]) =>
    (await importPath(write('pack/pack.json', JSON.stringify({ version: 1, pack_name: 'Noite', entries }))))!

  it('links the good files with their credits, and tells what was refused and what stays synthetic', async () => {
    write('pack/sons/drone.mp3')
    write('pack/bed.ogg')
    const result = await importPack(
      entry('mythos.level2_drone', 'sons\\drone.mp3', { gain_db: -6, trim_start: 1, trim_end: 2.5 }),
      entry('push.fail_impact', 'nada.mp3'),
      entry('nope', 'bed.ogg'),
      entry('mythos.level1_bed', 'bed.ogg', { loop: false })
    )
    expect(result.pack_name).toBe('Noite')
    expect(result.mapped).toMatchObject([
      {
        slot_id: 'mythos.level2_drone', isNew: true,
        asset: { title: 'drone', type: 'ambience', start_ms: 1000, end_ms: 2500, file_path: join(dir, 'pack', 'sons', 'drone.mp3'), credit: { pack_name: 'Noite', ...CREDIT } }
      },
      { slot_id: 'mythos.level1_bed', isNew: true, asset: { type: 'sfx', start_ms: 0, end_ms: null } }
    ])
    expect(result.refused).toMatchObject([
      { index: 1, slot_id: 'push.fail_impact', reason: 'O arquivo nada.mp3 não está na pasta do pacote.' },
      { index: 2, slot_id: 'nope' }
    ])
    expect(result.synthetic).toEqual(NATIVE_SOUND_IDS.filter((id) => !['mythos.level2_drone', 'mythos.level1_bed'].includes(id)))
    expect(get('mythos.level2_drone')).toMatchObject({ mode: 'custom', custom_asset_id: result.mapped[0].asset.id, enabled: true })
    expect(get('mythos.level2_drone').volume).toBeCloseTo(0.501, 3)
    // Level 1 is the clean ambience of the investigation until the Keeper says otherwise
    expect(get('mythos.level1_bed')).toMatchObject({ mode: 'custom', enabled: false })
    expect(result.mapped.map(({ asset }) => asset.is_native_only)).toEqual([1, 1])
  })

  it('keeps what the Keeper had already set: a slot turned off, and the cut of a known sound', async () => {
    const file = write('pack/a.mp3')
    const { id } = AssetRepo.create({ title: 'Meu som', type: 'music', file_path: file })
    AssetRepo.update(id, { start_ms: 100, end_ms: 900, volume: 0.2 })
    update('mythos.level2_drone', { enabled: false })
    const { mapped } = await importPack(entry('mythos.level2_drone', 'a.mp3', { trim_start: 3 }))
    expect(mapped).toMatchObject([{ isNew: false, asset: { id, title: 'Meu som', type: 'music', start_ms: 100, end_ms: 900, volume: 0.2, credit: CREDIT, is_native_only: 0 } }])
    expect(get('mythos.level2_drone')).toMatchObject({ mode: 'custom', enabled: false })
  })

  it('uses one asset for a file in two slots, and imports the same pack again without repeating', async () => {
    write('pack/a.mp3')
    const entries = [entry('sanity.whispers_mid', 'a.mp3'), entry('sanity.whispers_panic', 'a.mp3')]
    const first = await importPack(...entries)
    expect(first.mapped.map(({ isNew }) => isNew)).toEqual([true, false])
    await importPack(...entries)
    expect(AssetRepo.getAll()).toHaveLength(1)
  })

  it('refuses a link that leads out of the folder', async () => {
    write('fora/a.mp3')
    mkdirSync(join(dir, 'pack'))
    symlinkSync(join(dir, 'fora'), join(dir, 'pack', 'sons'), 'junction')
    const { mapped, refused } = await importPack(entry('mythos.level2_drone', 'sons/a.mp3'))
    expect(mapped).toEqual([])
    expect(refused).toMatchObject([{ index: 0, reason: expect.stringContaining('para fora') }])
    expect(AssetRepo.getAll()).toEqual([])
  })

  it('copies the files when the setting is on, and leaves nothing behind when the database fails', async () => {
    SettingsRepo.setAll([['copy_imports_to_library', 'true']])
    const original = write('pack/a.mp3')
    write('pack/b.mp3')
    const library = join(dir, 'data', 'library')
    connection.db.exec("CREATE TRIGGER full BEFORE INSERT ON native_sound_configs WHEN NEW.slot_id = 'push.success_chord' BEGIN SELECT RAISE(ABORT, 'disk full'); END")
    const entries = [entry('push.fail_impact', 'a.mp3'), entry('push.success_chord', 'b.mp3')]
    await expect(importPack(...entries)).rejects.toThrow('disk full')
    expect(AssetRepo.getAll()).toEqual([])
    expect(getAll()).toEqual(DEFAULTS)
    expect(readdirSync(library)).toEqual([])
    expect(existsSync(original)).toBe(true)

    connection.db.exec('DROP TRIGGER full')
    const { mapped } = await importPack(...entries)
    expect(mapped.map(({ asset }) => dirname(asset.file_path!))).toEqual([library, library])
    expect(existsSync(original)).toBe(true)
  })

  it('refuses a manifest that is not one, or is too big, without touching anything', async () => {
    for (const [content, reason] of [['{', 'JSON'], ['[]', 'objeto'], [' '.repeat(MAX_MANIFEST_LENGTH * 4 + 1), 'grande demais']]) {
      const result = await importPath(write('pack/pack.json', content))
      expect(result).toMatchObject({ pack_name: null, mapped: [], refused: [{ index: null, reason: expect.stringContaining(reason) }] })
      expect(result!.synthetic).toEqual(NATIVE_SOUND_IDS)
    }
    expect(await importPath(null)).toBeNull()
    expect(rows()).toBe(0)
  })
})
