import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import { defaultNativeSound, MAX_MANIFEST_LENGTH, NATIVE_SOUND_IDS } from '../../../src/shared/native-sounds.js'
import type { NativeSoundId, NativeSoundUpdate } from '../../../src/shared/native-sounds.js'
import { defaultBoutEffect, MAX_STINGERS_PER_POOL } from '../../../src/shared/psychological.js'
import { VOICE_PARAM_IDS, VOICE_PARAM_RANGES } from '../../../src/shared/voice-presets.js'
import type { CustomVoiceData } from '../../../src/shared/voice-presets.js'
import type { PackExportResult, PackImportResult } from '../../../src/shared/types/ipc.js'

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
const { NativeSoundRepo } = await import('../../services/db/repositories/native-sound.repo.js')
const { PsychologicalRepo } = await import('../../services/db/repositories/psychological.repo.js')
const { SettingsRepo } = await import('../../services/db/repositories/settings.repo.js')
const { VoicePresetRepo } = await import('../../services/db/repositories/voice-preset.repo.js')
const { registerPackHandlers } = await import('./pack.ipc.js')
registerPackHandlers()

const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const getAll = () => NativeSoundRepo.getAll()
const get = (id: NativeSoundId) => NativeSoundRepo.get(id)
const update = (id: NativeSoundId, data: NativeSoundUpdate) => NativeSoundRepo.update(id, data)
const DEFAULTS = NATIVE_SOUND_IDS.map(defaultNativeSound)
const rows = () => connection.db.prepare('SELECT COUNT(*) FROM native_sound_configs').pluck().get()

const openDatabase = () => {
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
}
let dir: string
beforeEach(() => {
  showOpenDialog.mockReset()
  openDatabase()
})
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
  return await invoke('pack:importV2') as PackImportResult | null
}
const importV1 = async (...entries: unknown[]) =>
  (await importPath(write('pack/pack.json', JSON.stringify({ version: 1, pack_name: 'Noite', entries }))))!

describe('a pack of version 1', () => {
  it('links the good files with their credits, and tells what was refused and what stays synthetic', async () => {
    write('pack/sons/drone.mp3')
    write('pack/bed.ogg')
    const result = await importV1(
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
    const { mapped } = await importV1(entry('mythos.level2_drone', 'a.mp3', { trim_start: 3 }))
    expect(mapped).toMatchObject([{ isNew: false, asset: { id, title: 'Meu som', type: 'music', start_ms: 100, end_ms: 900, volume: 0.2, credit: CREDIT, is_native_only: 0 } }])
    expect(get('mythos.level2_drone')).toMatchObject({ mode: 'custom', enabled: false })
  })

  it('uses one asset for a file in two slots, and imports the same pack again without repeating', async () => {
    write('pack/a.mp3')
    const entries = [entry('sanity.whispers_mid', 'a.mp3'), entry('sanity.whispers_panic', 'a.mp3')]
    const first = await importV1(...entries)
    expect(first.mapped.map(({ isNew }) => isNew)).toEqual([true, false])
    await importV1(...entries)
    expect(AssetRepo.getAll()).toHaveLength(1)
  })

  it('refuses a link that leads out of the folder', async () => {
    write('fora/a.mp3')
    mkdirSync(join(dir, 'pack'))
    symlinkSync(join(dir, 'fora'), join(dir, 'pack', 'sons'), 'junction')
    const { mapped, refused } = await importV1(entry('mythos.level2_drone', 'sons/a.mp3'))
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
    await expect(importV1(...entries)).rejects.toThrow('disk full')
    expect(AssetRepo.getAll()).toEqual([])
    expect(getAll()).toEqual(DEFAULTS)
    expect(readdirSync(library)).toEqual([])
    expect(existsSync(original)).toBe(true)

    connection.db.exec('DROP TRIGGER full')
    const { mapped } = await importV1(...entries)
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

describe('a pack of version 2', () => {
  const VOICE = {
    ...Object.fromEntries(VOICE_PARAM_IDS.map((id) => [id, VOICE_PARAM_RANGES[id].neutral])),
    name: 'Coisa no poço', npc_role: 'Dagon', campaign_hint: '', acting_notes: 'Devagar.\nPausas.', quick_knobs: ['pitch_semitones', 'reverb_mix']
  } as CustomVoiceData
  const exportPack = async (parent: string | null = dir) => {
    showOpenDialog.mockResolvedValueOnce({ canceled: parent === null, filePaths: parent === null ? [] : [parent] })
    return await invoke('pack:exportV2') as PackExportResult
  }
  const exported = async () => {
    const result = await exportPack()
    if (result.status !== 'exported') throw new Error(result.status)
    return result
  }
  const importV2 = async (more: object) => (await importPath(write('pack/pack.json', JSON.stringify({ version: 2, pack_name: 'Noite', ...more }))))!
  const file = (name: string, more = {}) => ({ file: name, title: basename(name), type: 'sfx', sound: {}, credit: null, ...more })
  const stinger = (name: string, more = {}) => ({ pool_id: 'violence', file: name, enabled: true, volume: 1, ...more })

  /** A library with a bit of everything. */
  const fill = () => {
    const add = (title: string, name: string) => AssetRepo.create({ title, type: 'sfx', file_path: write(name), file_size: Buffer.byteLength(name) }).id
    const drone = add('Drone: "o fundo".', 'lib/a.MP3')
    AssetRepo.update(drone, { volume: 0.4, start_ms: 500, end_ms: 2500, fade_in_ms: 300, filter_type: 'lowpass', pan: -0.5, duck_ambient: 0, spatial_path: 'orbit', spatial_depth: 0.3, spatial_speed: 2, keeper_notes: 'secret' })
    AssetRepo.setCredit(drone, { pack_name: 'Outro', ...CREDIT })
    const cry = add('Grito', 'lib/b.ogg')
    update('mythos.level2_drone', { mode: 'custom', custom_asset_id: drone, volume: 0.7, enabled: false, dsp_params: { echo_seconds: 9 } })
    update('mythos.vacuum_hum', { dsp_params: { pitch_hz: 90 } })
    PsychologicalRepo.updateBout('violence', { level: 0.3, min_interval_s: 7, max_interval_s: 9, spatial_path: 'corners', rhythm: 'rising', first_wait_s: 2 })
    for (const [pool, id, change] of [['violence', cry, { volume: 0.2, moment: 'after' }], ['violence', drone, { enabled: false }], ['loss_minor', cry, {}]] as const) {
      PsychologicalRepo.updateStinger(PsychologicalRepo.addStinger(pool, id).id, change)
    }
    VoicePresetRepo.create(VOICE)
  }
  /** Everything that a pack carries, without what is of one database. */
  const setup = () => {
    const sound = (id: number | null) => {
      if (id === null) return null
      const { title, type, volume, start_ms, end_ms, fade_in_ms, filter_type, pan, duck_ambient, spatial_path, spatial_depth, spatial_speed, credit } = AssetRepo.getById(id)!
      return { title, type, volume, start_ms, end_ms, fade_in_ms, filter_type, pan, duck_ambient, spatial_path, spatial_depth, spatial_speed, credit }
    }
    const { bouts, stingers } = PsychologicalRepo.getAll()
    return {
      slots: getAll().map(({ custom_asset_id, ...rest }) => ({ ...rest, sound: sound(custom_asset_id) })),
      bouts,
      stingers: stingers.map(({ pool_id, enabled, volume, moment, asset_id }) => ({ pool_id, enabled, volume, moment, sound: sound(asset_id) })),
      voices: VoicePresetRepo.getAll().map((voice) => ({ ...voice, id: 0, created_at: '', updated_at: '' }))
    }
  }

  it('takes everything to another computer, and does not repeat when it is imported again', async () => {
    fill()
    const before = setup()
    const result = await exported()
    expect(result).toMatchObject({ slots: 2, bouts: 1, stingers: 3, voices: 1, missing: [] })
    expect(basename(result.folder)).toMatch(/^Tenebrisona \d{4}-\d\d-\d\d$/)
    expect(readdirSync(join(result.folder, 'sounds')).sort()).toEqual(['001 Drone- -o fundo-.mp3', '002 Grito.ogg'])
    const text = readFileSync(join(result.folder, 'manifest.json'), 'utf8')
    // Nothing of this computer goes with it
    for (const secret of [dir, 'secret', 'custom_asset_id', 'created_at']) expect(text).not.toContain(JSON.stringify(secret).slice(1, -1))
    expect(readFileSync(join(dir, 'lib/a.MP3'), 'utf8')).toBe('lib/a.MP3')

    openDatabase()
    rmSync(join(dir, 'lib'), { recursive: true })
    const first = (await importPath(join(result.folder, 'manifest.json')))!
    expect(first).toMatchObject({ mapped: [{ slot_id: 'mythos.level2_drone', isNew: true }], adjusted: 1, bouts: 1, stingers: 3, voices: 1, refused: [] })
    expect(first.assets.map(({ title, is_native_only }) => [title, is_native_only])).toEqual([['Drone: "o fundo".', 1], ['Grito', 1]])
    expect(setup()).toEqual(before)

    const again = (await importPath(join(result.folder, 'manifest.json')))!
    expect(again).toMatchObject({ mapped: [{ isNew: false }], stingers: 0, voices: 0, refused: [] })
    expect(setup()).toEqual(before)
    expect(AssetRepo.getAll()).toHaveLength(2)
  })

  it('finds the originals when it comes back to the computer that made it', async () => {
    fill()
    const before = setup()
    const { folder } = await exported()
    await importPath(join(folder, 'manifest.json'))
    expect(setup()).toEqual(before)
    expect(AssetRepo.getAll()).toHaveLength(2)
  })

  it('never writes over another folder, and leaves none behind when it fails', async () => {
    fill()
    const { folder } = await exported()
    expect((await exported()).folder).toBe(`${folder} (2)`)
    expect(await exportPack(null)).toEqual({ status: 'canceled' })
    // The place of the copies cannot be made in a folder that is not there
    await expect(exportPack(join(dir, 'nowhere'))).rejects.toThrow('ENOENT')
    expect(readdirSync(dir).filter((name) => name.startsWith('Tenebrisona'))).toHaveLength(2)
  })

  it('leaves out what is not on the disk, and says so', async () => {
    fill()
    rmSync(join(dir, 'lib/a.MP3'))
    expect(await exported()).toMatchObject({ slots: 1, stingers: 2, missing: ['Drone: "o fundo".'] })
  })

  it('has nothing to export when everything is as it came', async () => {
    expect(await exportPack()).toEqual({ status: 'empty', missing: [] })
    expect(showOpenDialog).not.toHaveBeenCalled()
  })

  it('leaves alone what the pack does not say', async () => {
    update('push.fail_impact', { volume: 0.1 })
    PsychologicalRepo.updateBout('flee', { level: 0.1 })
    await importV2({ slots: [{ slot_id: 'mythos.vacuum_hum', mode: 'synthetic', volume: 0.5 }] })
    expect(get('push.fail_impact').volume).toBe(0.1)
    expect(PsychologicalRepo.getBout('flee').level).toBe(0.1)
    expect(get('mythos.vacuum_hum')).toEqual({ ...defaultNativeSound('mythos.vacuum_hum'), volume: 0.5 })
  })

  it('refuses each bad item with its reason, and takes the others', async () => {
    write('fora.mp3')
    write('pack/a.mp3')
    symlinkSync(dir, join(dir, 'pack', 'atalho'), 'junction')
    const bad = ['../fora.mp3', 'C:\\fora.mp3', '/etc/a.mp3', 'a.exe', 'sons/..\\..\\fora.mp3', 'a.mp3 ', 'a.mp3:x.mp3', 7]
    const { refused, ...result } = await importV2({
      files: [
        file('a.mp3'), file('A.mp3'), file('atalho/fora.mp3'), file('nada.mp3'), file('b.mp3', { sound: { volume: 9 } }),
        file('c.mp3', { sound: { start_ms: 50, end_ms: 20 } }), file('d.mp3', { credit: { ...CREDIT, pack_name: 'x', source_url: 'javascript:alert(1)' } }),
        ...bad.map((name) => ({ ...file('x'), file: name })), null
      ],
      slots: [
        { slot_id: 'mythos.level2_drone', mode: 'custom', file: 'a.mp3' }, { slot_id: 'mythos.level2_drone', mode: 'synthetic' },
        { slot_id: 'future.slot', mode: 'synthetic' }, { slot_id: 'constructor', mode: 'synthetic' }, { slot_id: 'mythos.level1_bed', mode: 'custom', file: '../fora.mp3' },
        { slot_id: 'mythos.level3_heartbeat', mode: 'custom', file: 'atalho/fora.mp3' }, { slot_id: 'mythos.vacuum_hum', mode: 'synthetic', dsp_params: { pitch_hz: 1e9 } },
        { slot_id: 'push.fail_impact', mode: 'custom', custom_asset_id: 1 }
      ],
      bouts: [{ kind: 'violence', level: 0.4 }, { kind: 'violence', level: 0.1 }, { kind: 'boredom' }, { kind: 'flee', level: 2 }],
      stingers: [stinger('a.mp3'), stinger('a.mp3', { volume: 0.5 }), stinger('nada.mp3'), stinger('a.mp3', { pool_id: 'x' }), stinger('a.mp3', { volume: -1 }), stinger('b.mp3')],
      voices: [VOICE, VOICE, { ...VOICE, reverb_mix: 3 }, 'x']
    })
    expect(result).toMatchObject({ pack_name: 'Noite', mapped: [{ slot_id: 'mythos.level2_drone' }], adjusted: 0, bouts: 1, stingers: 1, voices: 1 })
    const of = (list: string) => refused.filter((problem) => problem.list === list).map(({ index }) => index).sort((a, b) => a! - b!)
    expect({ files: of('files'), slots: of('slots'), bouts: of('bouts'), stingers: of('stingers'), voices: of('voices') }).toEqual({
      files: [1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], slots: [1, 2, 3, 4, 5, 6, 7], bouts: [1, 2, 3], stingers: [2, 3, 4, 5], voices: [2, 3]
    })
    expect(refused.find(({ list, index }) => list === 'slots' && index === 2)).toMatchObject({ slot_id: 'future.slot', reason: expect.stringContaining('não tem este efeito') })
    expect(refused.find(({ list, index }) => list === 'slots' && index === 5)!.reason).toContain('para fora')
    for (const { reason } of refused) expect(reason).not.toMatch(/must be|must not/)
    // The same file twice in a pool is one stinger, with what came last
    expect(PsychologicalRepo.getAll().stingers).toMatchObject([{ pool_id: 'violence', volume: 0.5 }])
    expect(PsychologicalRepo.getBout('flee')).toEqual(defaultBoutEffect('flee'))
    expect(AssetRepo.getAll().map(({ file_path }) => file_path)).toEqual([join(dir, 'pack', 'a.mp3')])
  })

  it('refuses the whole pack when it is not one', async () => {
    for (const more of [{ pack_name: ' ' }, { files: {} }, { slots: 'x' }, { voices: Array(1001).fill(VOICE) }, { stingers: { length: 1 } }]) {
      expect(await importV2(more), JSON.stringify(more).slice(0, 60)).toMatchObject({ pack_name: null, mapped: [], voices: 0, refused: [{ index: null }] })
    }
    expect([rows(), AssetRepo.getAll(), VoicePresetRepo.getAll()]).toEqual([0, [], []])
  })

  it('does not go past the limit of a pool', async () => {
    const names = Array.from({ length: MAX_STINGERS_PER_POOL + 2 }, (_, i) => `${i}.mp3`)
    for (const name of names) write(`pack/${name}`)
    const { stingers, refused } = await importV2({ files: names.map((name) => file(name)), stingers: names.map((name) => stinger(name)) })
    expect(stingers).toBe(MAX_STINGERS_PER_POOL)
    expect(refused.map(({ index }) => index)).toEqual([50, 51])
    // What was refused does not enter the app
    expect(AssetRepo.getAll()).toHaveLength(MAX_STINGERS_PER_POOL)
  })

  it('changes nothing when the database fails halfway', async () => {
    SettingsRepo.setAll([['copy_imports_to_library', 'true']])
    write('pack/a.mp3')
    connection.db.exec("CREATE TRIGGER full BEFORE INSERT ON voice_presets BEGIN SELECT RAISE(ABORT, 'disk full'); END")
    const pack = {
      files: [file('a.mp3')], slots: [{ slot_id: 'mythos.level2_drone', mode: 'custom', file: 'a.mp3' }], bouts: [{ kind: 'flee', level: 0 }],
      stingers: [stinger('a.mp3')], voices: [VOICE]
    }
    await expect(importV2(pack)).rejects.toThrow('disk full')
    expect(getAll()).toEqual(DEFAULTS)
    expect(PsychologicalRepo.getAll().stingers).toEqual([])
    expect(PsychologicalRepo.getBout('flee')).toEqual(defaultBoutEffect('flee'))
    expect(AssetRepo.getAll()).toEqual([])
    expect(readdirSync(join(dir, 'data', 'library'))).toEqual([])
  })
})
