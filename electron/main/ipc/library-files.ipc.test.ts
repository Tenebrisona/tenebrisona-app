import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMigrations } from '../../services/db/migrations/index.js'
import type { Asset } from '../../../src/shared/types/investigation.types.js'
import type { ImportResult, RelinkFolderResult, RelinkResult } from '../../../src/shared/types/ipc.js'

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
const { registerLibraryFileHandlers } = await import('./library-files.ipc.js')
registerLibraryFileHandlers()

const invoke = async (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)
const choose = (path: string | null) =>
  showOpenDialog.mockResolvedValueOnce({ canceled: path === null, filePaths: path === null ? [] : [path] })

let dir: string
beforeEach(() => {
  dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'tenebrisona-files-')))
  userData.path = join(dir, 'data')
  showOpenDialog.mockReset()
  connection.db = new Database(':memory:')
  connection.db.pragma('foreign_keys = ON')
  runMigrations(connection.db)
  return () => rmSync(dir, { recursive: true, force: true })
})

function write(name: string, content = name): string {
  const path = join(dir, name)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
  return path
}
const add = (file_path: string, title = 'Som') => invoke('asset:import', { title, type: 'sfx', file_path }) as Promise<ImportResult>
const check = async () => Object.fromEntries((await invoke('asset:checkFiles') as Asset[]).map(({ title, missing_flag }) => [title, missing_flag]))

it('keeps the sounds of the app apart, until the Keeper brings one to the library', async () => {
  const [mine, own] = [join(dir, 'mine.mp3'), join(dir, 'own.mp3')]
  for (const file of [mine, own]) writeFileSync(file, file)
  const bring = (file_path: string, native_only?: unknown) =>
    invoke('asset:import', { title: 'Som', type: 'sfx', file_path, native_only }) as Promise<ImportResult>
  await expect(bring(own, 1)).rejects.toThrow('native_only')
  expect((await bring(own, true)).asset.is_native_only).toBe(1)
  expect(await bring(own)).toMatchObject({ isNew: false, asset: { is_native_only: 0 } })
  expect((await bring(mine)).asset.is_native_only).toBe(0)
  expect((await bring(mine, true)).asset.is_native_only).toBe(0)
})

describe('what a file says of itself', () => {
  const u32 = (value: number) => Buffer.from([value >>> 24, (value >> 16) & 255, (value >> 8) & 255, value & 255])
  const mp3 = (frames: Record<string, string>) => {
    const body = Buffer.concat(Object.entries(frames).map(([id, text]) => Buffer.concat([Buffer.from(id), u32(text.length + 1), Buffer.from([0, 0, 0]), Buffer.from(text, 'latin1')])))
    return Buffer.concat([Buffer.from('ID3\x03\0\0'), Buffer.from([0, 0, body.length >> 7, body.length & 127]), body, Buffer.from('sound')])
  }
  const bring = (file: string, more = {}) =>
    invoke('asset:import', { title: 'arquivo_01', type: 'auto', file_path: join(dir, file), duration_ms: 200_000, ...more }) as Promise<ImportResult>
  const put = (name: string, frames: Record<string, string>) => {
    write(name, '')
    writeFileSync(join(dir, name), mp3(frames))
    return name
  }
  const tags = { TIT2: 'Noturno', TPE1: 'Ana', TALB: 'Noite', TBPM: '92.5', TKEY: 'Dbm' }

  it('is saved with a new sound, and says what it is', async () => {
    expect((await bring(put('a.mp3', tags))).asset).toMatchObject({
      title: 'Noturno', type: 'music', artist: 'Ana', album: 'Noite', bpm: 92.5, key: 'C#m', duration_ms: 200_000, original_filename: 'a.mp3'
    })
    expect((await bring(put('Chuva.mp3', {}))).asset).toMatchObject({ title: 'arquivo_01', type: 'ambience', artist: null, bpm: null, key: null })
    expect((await bring(put('Porta.mp3', { TIT2: 'Track 03' }), { duration_ms: 2000 })).asset).toMatchObject({ title: 'arquivo_01', type: 'sfx' })
    expect((await bring(put('voz.mp3', {}), { duration_ms: null })).asset.type).toBe('music')
  })

  it('does not rename a sound of the app, or one that was already in the library', async () => {
    const file = put('a.mp3', tags)
    const native = await bring(file, { native_only: true, type: 'sfx' })
    expect(native.asset).toMatchObject({ title: 'arquivo_01', type: 'sfx' })
    expect((await bring(file)).asset).toMatchObject({ title: 'arquivo_01', type: 'music', is_native_only: 0 })
    await bring(file, { type: 'voice' })
    expect(AssetRepo.getById(native.asset.id)!.type).toBe('music')
  })

  it('refuses a duration that is not one', async () => {
    for (const duration_ms of [-1, 1.5, '3', 1e12]) await expect(bring(put('a.mp3', {}), { duration_ms })).rejects.toThrow('duration_ms')
  })
})

describe('asset:import', () => {
  it('refuses an import without a valid title, type or path', async () => {
    const valid = { title: 'x', type: 'sfx', file_path: '/x.mp3' }
    for (const [change, message] of [
      [{ title: '  ' }, 'title'], [{ type: 'video' }, 'type'], [{ file_path: 'x.mp3' }, 'absolute'], [{ file_path: null }, 'absolute']
    ] as const) {
      await expect(invoke('asset:import', { ...valid, ...change })).rejects.toThrow(message)
    }
    await expect(invoke('asset:import', [valid])).rejects.toThrow('asset must be an object')
    await expect(add(import.meta.filename)).rejects.toThrow()
    expect(AssetRepo.getAll()).toEqual([])
  })

  it.each([false, true])('imports the same file only once, however its path is written (copy: %s)', async (copy) => {
    SettingsRepo.setAll([['copy_imports_to_library', String(copy)]])
    const file = write('Chuva.mp3')
    const [first, second] = await Promise.all([add(file, 'A'), add(join(dir, 'x', '..', 'Chuva.mp3'), 'B')])
    // Either may reach the database first
    expect([first.isNew, second.isNew].sort()).toEqual([false, true])
    expect(second.asset).toEqual(first.asset)
    if (process.platform === 'win32') expect((await add(file.toUpperCase(), 'C')).isNew).toBe(false)
    expect(AssetRepo.getAll()).toHaveLength(1)
  })

  it('uses the original and keeps its size, without a copy, until the setting is on', async () => {
    const file = write('Chuva.mp3')
    expect((await add(file)).asset).toMatchObject({ file_path: file, file_size: 9, missing_flag: 0, credit: null })
    expect(existsSync(join(dir, 'data'))).toBe(false)
  })

  it('copies to the folder of the app, and leaves the original as it was', async () => {
    SettingsRepo.setAll([['copy_imports_to_library', 'true']])
    const file = write('Chuva.MP3', 'rain')
    const { asset } = await add(file)
    expect(dirname(asset.file_path!)).toBe(join(dir, 'data', 'library'))
    expect(asset.file_path).toMatch(/Chuva-[0-9a-f]{16}\.mp3$/)
    expect(readFileSync(asset.file_path!, 'utf8')).toBe('rain')
    expect(readFileSync(file, 'utf8')).toBe('rain')
    // Another file with the same name does not take its place
    const other = await add(write('b/Chuva.mp3', 'pain'))
    expect(other.isNew).toBe(true)
    expect(readFileSync(asset.file_path!, 'utf8')).toBe('rain')
    expect(readdirSync(join(dir, 'data', 'library'))).toHaveLength(2)
  })

  it('knows a file that it already copied after the setting is off, and brings back a lost copy', async () => {
    SettingsRepo.setAll([['copy_imports_to_library', 'true']])
    const file = write('Chuva.mp3')
    const { asset } = await add(file)
    SettingsRepo.setAll([['copy_imports_to_library', 'false']])
    rmSync(asset.file_path!)
    expect(await check()).toEqual({ Som: 1 })
    const again = await add(file)
    expect(again).toMatchObject({ isNew: false, asset: { id: asset.id, missing_flag: 0 } })
    expect(existsSync(asset.file_path!)).toBe(true)
  })

  it('leaves no copy behind when the sound cannot be saved', async () => {
    SettingsRepo.setAll([['copy_imports_to_library', 'true']])
    const file = write('Chuva.mp3')
    connection.db.exec("CREATE TRIGGER full BEFORE INSERT ON assets BEGIN SELECT RAISE(ABORT, 'disk full'); END")
    await expect(add(file)).rejects.toThrow('disk full')
    expect(readdirSync(join(dir, 'data', 'library'))).toEqual([])
    expect(existsSync(file)).toBe(true)
  })
})

describe('asset:checkFiles', () => {
  it('marks what is gone and what came back, and learns the size of older sounds', async () => {
    const file = write('a.mp3', '12345')
    AssetRepo.create({ title: 'A', type: 'sfx', file_path: file })
    AssetRepo.create({ title: 'Pasta', type: 'sfx', file_path: dir })
    AssetRepo.create({ title: 'Sem arquivo', type: 'sfx', file_path: null })
    expect(await check()).toEqual({ A: 0, Pasta: 1, 'Sem arquivo': 0 })
    expect(AssetRepo.getByPath(file)).toMatchObject({ file_size: 5 })
    renameSync(file, `${file}.old`)
    expect(await check()).toMatchObject({ A: 1 })
    // The size stays, to recognize the file
    expect(AssetRepo.getByPath(file)).toMatchObject({ file_size: 5 })
    renameSync(`${file}.old`, file)
    expect(await check()).toMatchObject({ A: 0 })
  })
})

/** A sound with everything that the Keeper can set, used by a playlist, a scene and a slot. */
async function addRich(file: string): Promise<Asset> {
  const { asset: { id } } = await add(file, 'Rico')
  AssetRepo.update(id, { type: 'music', volume: 0.3, start_ms: 100, end_ms: 900, bpm: 90, key: 'Am', tags: ['Noite'] })
  AssetRepo.setCredit(id, { pack_name: 'P', license: 'CC0', source_url: 'https://a.b', author: 'Ana' })
  connection.db.exec(`
    INSERT INTO investigations (id, title, type) VALUES (1, 'A', 'oneshot');
    INSERT INTO playlists (id, investigation_id, name) VALUES (1, 1, 'L');
    INSERT INTO playlist_items (playlist_id, asset_id) VALUES (1, ${id});
    INSERT INTO scenes (id, investigation_id, name) VALUES (1, 1, 'C');
    INSERT INTO scene_steps (scene_id, position, kind, asset_id) VALUES (1, 0, 'effect', ${id});
    INSERT INTO native_sound_configs (slot_id, mode, custom_asset_id, volume) VALUES ('push.fail_impact', 'custom', ${id}, 1);
  `)
  return AssetRepo.getById(id)!
}
const links = () => ['playlist_items', 'scene_steps', 'native_sound_configs'].map((table) => connection.db.prepare(`SELECT * FROM ${table}`).all())

describe('asset:relink', () => {
  const relink = (id: unknown) => invoke('asset:relink', id) as Promise<RelinkResult>

  it('changes only the path, and keeps everything that uses the sound', async () => {
    const file = write('a.mp3')
    const asset = await addRich(file)
    const before = links()
    const moved = join(dir, 'novo.mp3')
    renameSync(file, moved)
    await check()
    choose(moved)
    expect(await relink(asset.id)).toEqual({ status: 'relinked', asset: { ...asset, file_path: moved } })
    expect(links()).toEqual(before)
  })

  it('refuses a file of another sound, or one that is not audio, and does nothing when canceled', async () => {
    const { asset } = await add(write('a.mp3'), 'A')
    const other = await add(write('b.mp3'), 'Sino')
    choose(other.asset.file_path)
    expect(await relink(asset.id)).toEqual({ status: 'refused', message: 'Este arquivo já está na biblioteca, como “Sino”.' })
    for (const bad of [write('a.txt'), join(dir, 'nada.mp3')]) {
      choose(bad)
      expect(await relink(asset.id)).toMatchObject({ status: 'refused' })
    }
    choose(null)
    expect(await relink(asset.id)).toEqual({ status: 'canceled' })
    expect(AssetRepo.getById(asset.id)).toEqual(asset)
  })

  it('refuses an invalid or unknown id without opening the window', async () => {
    for (const id of [0, '1', null, undefined, 1.5]) await expect(relink(id)).rejects.toThrow('id')
    await expect(relink(99)).rejects.toThrow('not found')
    expect(showOpenDialog).not.toHaveBeenCalled()
  })
})

describe('asset:relinkFolder', () => {
  const relinkFolder = (path: string | null) => {
    choose(path)
    return invoke('asset:relinkFolder') as Promise<RelinkFolderResult | null>
  }

  it('finds the missing sounds at any depth, and leaves the others alone', async () => {
    const file = write('a/chuva.mp3', 'rain')
    const asset = await addRich(file)
    const present = await add(write('a/sino.mp3'), 'Sino')
    write('novo/sino.mp3', 'a/sino.mp3')
    const before = links()
    mkdirSync(join(dir, 'novo', 'x', 'y'), { recursive: true })
    const moved = join(dir, 'novo', 'x', 'y', 'chuva.mp3')
    renameSync(file, moved)
    write('novo/chuva.mp3', 'other size')
    expect(await relinkFolder(join(dir, 'novo'))).toEqual({ relinked: [{ ...asset, file_path: moved }], unresolved: [] })
    expect(links()).toEqual(before)
    expect(AssetRepo.getById(present.asset.id)).toEqual(present.asset)
  })

  it('does not guess', async () => {
    const lose = async (title: string, name: string, content: string) => {
      const { asset } = await add(write(name, content), title)
      rmSync(asset.file_path!)
      return asset
    }
    await lose('Dois iguais', 'a/dois.mp3', '1234')
    await lose('Outro tamanho', 'a/tamanho.mp3', '1234')
    await lose('Sumiu', 'a/sumiu.mp3', '1234')
    await lose('Gêmeo A', 'a/gemeo.mp3', '1234')
    await lose('Gêmeo B', 'b/gemeo.mp3', '5678')
    await lose('Em uso', 'a/uso.mp3', '1234')
    AssetRepo.create({ title: 'Sem tamanho', type: 'sfx', file_path: join(dir, 'a', 'antigo.mp3') })
    for (const name of ['1/dois', '2/dois', 'gemeo', 'antigo', 'uso']) write(`novo/${name}.mp3`, '1234')
    write('novo/tamanho.mp3', '12345')
    await add(join(dir, 'novo', 'uso.mp3'), 'Dono')
    const before = AssetRepo.getAll().map(({ file_path }) => file_path)

    const result = await relinkFolder(join(dir, 'novo'))
    expect(result!.relinked).toEqual([])
    expect(Object.fromEntries(result!.unresolved.map(({ title, reason }) => [title, reason]))).toEqual({
      'Dois iguais': 'ambiguous', 'Outro tamanho': 'different_size', Sumiu: 'not_found', 'Gêmeo A': 'ambiguous',
      'Gêmeo B': 'ambiguous', 'Em uso': 'in_use', 'Sem tamanho': 'unknown_size'
    })
    expect(AssetRepo.getAll().map(({ file_path }) => file_path)).toEqual(before)
  })

  it('does nothing when canceled', async () => {
    expect(await relinkFolder(null)).toBeNull()
  })
})
