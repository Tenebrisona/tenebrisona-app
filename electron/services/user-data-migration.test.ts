import Database from 'better-sqlite3'
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync,
  symlinkSync, writeFileSync
} from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** What the disk refuses to do: each test sets its own. */
const disk = vi.hoisted(() => ({ onWrite: () => {}, onRename: () => {} }))
vi.mock('fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('fs')>()
  return {
    ...fs,
    writeSync: (...args: Parameters<typeof fs.writeSync>) => {
      disk.onWrite()
      return fs.writeSync(...args)
    },
    renameSync: (from: string, to: string) => {
      disk.onRename()
      fs.renameSync(from, to)
    }
  }
})

// Real databases on the disk, which other work on the machine makes slow
vi.setConfig({ testTimeout: 60_000 })

const { runMigrations } = await import('./db/migrations/index.js')
const { openDatabase } = await import('./db/open.js')
const { LEGACY_BACKUP, migrateUserData, MIGRATION_LOG, migrationFailureText, UserDataMigrationError } =
  await import('./user-data-migration.js')

let root: string, legacy: string, data: string
const inLegacy = (...path: string[]) => join(legacy, ...path)
const inData = (...path: string[]) => join(data, ...path)

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'tenebrisona-upgrade-')))
  legacy = join(root, 'tenebrisona-app')
  data = join(root, 'Tenebrisona')
  mkdirSync(legacy)
  disk.onWrite = () => {}
  disk.onRename = () => {}
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

/** The folder as a computer that lost power leaves it: the last changes are only in the write-ahead log. */
function createLegacyData(): void {
  mkdirSync(inLegacy('downloads', 'chuva'), { recursive: true })
  mkdirSync(inLegacy('library'))
  writeFileSync(inLegacy('downloads', 'Órgão da igreja.mp3'), 'organ')
  writeFileSync(inLegacy('downloads', 'chuva', 'forte.mp3'), 'rain')
  writeFileSync(inLegacy('downloads', 'not in the library.mp3'), 'loose')
  writeFileSync(inLegacy('library', 'porta.wav'), 'door')
  writeFileSync(inLegacy('solto.wav'), 'root')
  writeFileSync(inLegacy('tenebrisona.db.v8.bak'), 'an older copy')
  writeFileSync(join(root, 'fora.mp3'), 'outside')

  const live = join(root, 'live.db')
  const db = new Database(live)
  db.pragma('journal_mode = WAL')
  db.pragma('wal_autocheckpoint = 0')
  runMigrations(db)
  db.pragma('wal_checkpoint(TRUNCATE)')
  const addAsset = db.prepare("INSERT INTO assets (id, title, file_path, type) VALUES (?, ?, ?, 'sfx')")
  addAsset.run(1, 'Órgão', inLegacy('downloads', 'Órgão da igreja.mp3'))
  addAsset.run(2, 'Chuva', inLegacy('downloads', 'chuva', 'forte.mp3'))
  addAsset.run(3, 'Porta', inLegacy('library', 'porta.wav'))
  addAsset.run(4, 'Solto', inLegacy('solto.wav'))
  addAsset.run(5, 'Fora', join(root, 'fora.mp3'))
  addAsset.run(6, 'Perdido', inLegacy('downloads', 'perdido.mp3'))
  addAsset.run(7, 'Vizinha', join(root, 'tenebrisona-app-2', 'x.mp3'))
  addAsset.run(8, 'Sem arquivo', null)
  db.exec(`
    INSERT INTO investigations (id, title, type) VALUES (1, 'Máscaras', 'campaign');
    INSERT INTO investigators (investigation_id, player_name, character_name) VALUES (1, 'J', 'P');
    INSERT INTO asset_tags (asset_id, tag) VALUES (1, 'igreja');
    INSERT INTO playlists (id, investigation_id, name) VALUES (1, 1, 'Noite');
    INSERT INTO playlist_items (playlist_id, asset_id) VALUES (1, 1);
    INSERT INTO session_logs (investigation_id, event_type) VALUES (1, 'session_start');
    INSERT INTO settings (key, value) VALUES ('motion', 'full');
    INSERT INTO scenes (id, investigation_id, name) VALUES (1, 1, 'Porta');
    INSERT INTO scene_steps (scene_id, position, kind, asset_id) VALUES (1, 0, 'effect', 3);
    INSERT INTO native_sound_configs (slot_id, mode, custom_asset_id, volume) VALUES ('mythos.level2_drone', 'custom', 1, 0.8);
    INSERT INTO asset_credits (asset_id, pack_name, license, source_url, author)
      VALUES (1, 'Pacote', 'CC0', 'https://example.com', 'A');
    INSERT INTO psychological_stingers (pool_id, asset_id) VALUES ('phobia', 1);
    INSERT INTO bout_music (kind, asset_id) VALUES ('phobia', 1);
    INSERT INTO bout_effect_configs (kind, level, cutoff_hz, distortion, min_interval_s, max_interval_s) VALUES ('phobia', 0.3, 900, 0, 10, 20);
    INSERT INTO voice_presets VALUES
      (1, 'Coro', 0, -5, 0, 0, 0, 0.2, 120, 0.3, 0.5, 0.4, 0, 0, 0, -18, 1, '["pitch_semitones","reverb_mix"]', '2026-12-23', '2026-12-23', 'padre', 'Arkham', 'devagar', 0.4);
    INSERT INTO collections (id, name) VALUES (1, 'Porto');
    INSERT INTO collection_assets VALUES (1, 2);
    INSERT INTO investigation_soundboard (investigation_id, asset_id) VALUES (1, 2);
    INSERT INTO investigation_voices VALUES (1, 1);
    INSERT INTO scene_ambience_layers (scene_id, asset_id) VALUES (1, 2);
    INSERT INTO scene_stings (scene_id, asset_id) VALUES (1, 3);
    INSERT INTO scene_music_stems (scene_id, asset_id) VALUES (1, 1);
  `)
  for (const suffix of ['', '-wal', '-shm']) copyFileSync(live + suffix, inLegacy(`tenebrisona.db${suffix}`))
  db.close()
}

/** Every file with its content and time, to prove that nothing changed. */
const snapshot = (dir: string) => readdirSync(dir, { recursive: true, encoding: 'utf8' }).sort().map((name) => {
  const { mtimeMs } = statSync(join(dir, name))
  return [name, mtimeMs, statSync(join(dir, name)).isFile() ? readFileSync(join(dir, name)).toString('base64') : null]
})

function read<T>(path: string, action: (db: Database.Database) => T): T {
  const db = new Database(path, { readonly: true })
  try {
    return action(db)
  } finally {
    db.close()
  }
}
const allRows = (db: Database.Database) => {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").pluck().all() as string[]
  return Object.fromEntries(tables.map((name) => [name, db.prepare(`SELECT * FROM ${name}`).all()]))
}
const paths = (db: Database.Database) => db.prepare('SELECT file_path FROM assets ORDER BY id').pluck().all() as (string | null)[]
const lastLog = () => JSON.parse(readFileSync(inData(MIGRATION_LOG), 'utf8').trim().split('\n').at(-1)!)
function failure(): InstanceType<typeof UserDataMigrationError> {
  try {
    migrateUserData(legacy, data)
  } catch (error) {
    if (error instanceof UserDataMigrationError) return error
    throw error
  }
  throw new Error('The migration should have failed')
}

describe('migrateUserData', () => {
  it('brings every table, with what was only in the log, and does not touch the old folder', () => {
    createLegacyData()
    // The premise of the test: without its log, the old database is empty
    copyFileSync(inLegacy('tenebrisona.db'), join(root, 'no-log.db'))
    expect(read(join(root, 'no-log.db'), (db) => allRows(db).assets)).toEqual([])
    const before = snapshot(legacy)

    const result = migrateUserData(legacy, data)
    expect(result).toMatchObject({ migrated: true, files: 5, missing: [inLegacy('downloads', 'perdido.mp3')] })
    expect(snapshot(legacy)).toEqual(before)

    const old = read(inData(LEGACY_BACKUP), allRows)
    expect(Object.entries(old).filter(([, rows]) => rows.length === 0)).toEqual([])
    const { assets, ...rest } = read(inData('tenebrisona.db'), allRows)
    const { assets: oldAssets, ...oldRest } = old
    expect(rest).toEqual(oldRest)
    expect(assets).toHaveLength(oldAssets.length)
    expect(readFileSync(inData('tenebrisona.db.v8.bak'), 'utf8')).toBe('an older copy')
    expect(existsSync(inData('migration-partial'))).toBe(false)
    expect(lastLog()).toMatchObject({ event: 'migrated', from: legacy, files: 5, rows: { assets: 8, scenes: 1 } })
    openDatabase(inData('tenebrisona.db')).close()
  })

  it('keeps every sound playable after the old folder is deleted', () => {
    createLegacyData()
    migrateUserData(legacy, data)
    rmSync(legacy, { recursive: true })
    const files = read(inData('tenebrisona.db'), paths)
    expect(files).toEqual([
      inData('downloads', 'Órgão da igreja.mp3'), inData('downloads', 'chuva', 'forte.mp3'), inData('library', 'porta.wav'),
      inData('solto.wav'), join(root, 'fora.mp3'), inLegacy('downloads', 'perdido.mp3'), join(root, 'tenebrisona-app-2', 'x.mp3'), null
    ])
    expect(files.slice(0, 5).map((path) => readFileSync(path!, 'utf8'))).toEqual(['organ', 'rain', 'door', 'root', 'outside'])
    expect(readFileSync(inData('downloads', 'not in the library.mp3'), 'utf8')).toBe('loose')
  })

  it('finds the sounds when the folder is reached by another path', () => {
    createLegacyData()
    // The library has the real path, as with a user folder that Windows shortened or that is a link
    symlinkSync(root, join(root, 'link'), 'junction')
    migrateUserData(join(root, 'link', 'tenebrisona-app'), join(root, 'link', 'Tenebrisona'))
    expect(read(inData('tenebrisona.db'), paths)[0]).toBe(inData('downloads', 'Órgão da igreja.mp3'))
  })

  it.runIf(process.platform === 'win32')('finds the sounds written with another case', () => {
    createLegacyData()
    const db = new Database(inLegacy('tenebrisona.db'))
    db.exec('UPDATE assets SET file_path = upper(file_path) WHERE id = 2')
    db.close()
    migrateUserData(legacy, data)
    expect(read(inData('tenebrisona.db'), paths)[1]?.toLowerCase()).toBe(inData('downloads', 'chuva', 'forte.mp3').toLowerCase())
  })

  it('does nothing without an old database, or with a new one', () => {
    expect(migrateUserData(legacy, data)).toEqual({ migrated: false })
    expect(existsSync(data)).toBe(false)

    createLegacyData()
    mkdirSync(data)
    writeFileSync(inData('tenebrisona.db'), 'the new one')
    expect(migrateUserData(legacy, data)).toEqual({ migrated: false })
    expect(readdirSync(data)).toEqual(['tenebrisona.db'])
  })

  it('runs only once', () => {
    createLegacyData()
    migrateUserData(legacy, data)
    const db = openDatabase(inData('tenebrisona.db'))
    db.exec("UPDATE investigations SET title = 'Depois'")
    db.close()
    expect(migrateUserData(legacy, data)).toEqual({ migrated: false })
    expect(read(inData('tenebrisona.db'), (db) => db.prepare('SELECT title FROM investigations').pluck().get())).toBe('Depois')
  })

  it('ignores the log of a new database that is gone, and keeps a different sound already there', () => {
    createLegacyData()
    mkdirSync(inData('library'), { recursive: true })
    writeFileSync(inData('library', 'porta.wav'), 'another door')
    copyFileSync(inLegacy('tenebrisona.db-wal'), inData('tenebrisona.db-wal'))
    migrateUserData(legacy, data)
    expect(existsSync(inData('tenebrisona.db-wal'))).toBe(false)
    expect(readFileSync(inData('library', 'porta.wav'), 'utf8')).toBe('another door')
    expect(read(inData('tenebrisona.db'), paths)[2]).toBe(inData('library', 'porta (1).wav'))
    expect(readFileSync(inData('library', 'porta (1).wav'), 'utf8')).toBe('door')
  })
})

describe('a migration that fails', () => {
  it('never leaves a database behind, wherever it stops, and works on the next try', () => {
    createLegacyData()
    const before = snapshot(legacy)
    let renames = 0
    disk.onRename = () => { renames++ }
    migrateUserData(legacy, data)
    const total = renames
    expect(total).toBeGreaterThan(5)

    for (let stop = 1; stop <= total; stop++) {
      rmSync(data, { recursive: true })
      renames = 0
      disk.onRename = () => {
        if (++renames === stop) throw Object.assign(new Error('power loss'), { code: 'EIO' })
      }
      expect(failure()).toMatchObject({ reason: 'other', message: 'power loss' })
      expect(existsSync(inData('tenebrisona.db')), `stopped at ${stop}`).toBe(false)
    }
    disk.onRename = () => {}
    // As if the last attempt had been killed before it could clean up
    mkdirSync(inData('migration-partial'), { recursive: true })
    writeFileSync(inData('migration-partial', 'tenebrisona.db'), 'half')
    writeFileSync(inData('migration-partial', 'tenebrisona.db-wal'), 'half')
    expect(migrateUserData(legacy, data)).toMatchObject({ migrated: true, files: 5 })
    expect(readdirSync(inData('downloads')).sort()).toEqual(readdirSync(inLegacy('downloads')).sort())
    expect(snapshot(legacy)).toEqual(before)
  })

  it('reports a full disk, in the log and in the message', () => {
    createLegacyData()
    const before = snapshot(legacy)
    let writes = 0
    // The database fits, the sounds do not
    disk.onWrite = () => {
      if (++writes > 3) throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' })
    }
    const error = failure()
    expect(error.reason).toBe('disk-full')
    expect(existsSync(inData('tenebrisona.db'))).toBe(false)
    expect(existsSync(inData('migration-partial'))).toBe(false)
    expect(snapshot(legacy)).toEqual(before)
    expect(lastLog()).toMatchObject({ event: 'failed', reason: 'disk-full' })
    const text = migrationFailureText(error, legacy, data)
    for (const part of ['Não há espaço livre', 'continuam intactos', legacy, data, 'ENOSPC']) expect(text).toContain(part)
  })

  it.runIf(process.platform === 'win32')('refuses while the old app has the database open', () => {
    createLegacyData()
    const old = new Database(inLegacy('tenebrisona.db'))
    old.prepare('SELECT * FROM assets').all()
    try {
      expect(failure().reason).toBe('in-use')
      expect(existsSync(inData('tenebrisona.db'))).toBe(false)
    } finally {
      old.close()
    }
    expect(migrateUserData(legacy, data)).toMatchObject({ migrated: true })
  })

  it.runIf(process.platform !== 'win32')('refuses while the old app is running, but not after it crashed', () => {
    createLegacyData()
    symlinkSync(`${hostname()}-${process.pid}`, inLegacy('SingletonLock'))
    expect(failure().reason).toBe('in-use')
    rmSync(inLegacy('SingletonLock'))
    symlinkSync(`${hostname()}-999999999`, inLegacy('SingletonLock'))
    expect(migrateUserData(legacy, data)).toMatchObject({ migrated: true })
  })

  it('refuses a database that changes during the copy', () => {
    createLegacyData()
    disk.onWrite = () => writeFileSync(inLegacy('tenebrisona.db-wal'), 'changed')
    expect(failure().reason).toBe('in-use')
    expect(existsSync(inData('tenebrisona.db'))).toBe(false)
  })

  it('reports a damaged old database, and leaves it as it was', () => {
    createLegacyData()
    const good = readFileSync(inLegacy('tenebrisona.db'))
    rmSync(inLegacy('tenebrisona.db-wal'))
    rmSync(inLegacy('tenebrisona.db-shm'))
    const holed = Buffer.from(good)
    holed.fill(0xff, 4096)
    for (const content of [Buffer.from('not a database '.repeat(1000)), holed, Buffer.alloc(0)]) {
      writeFileSync(inLegacy('tenebrisona.db'), content)
      const before = snapshot(legacy)
      expect(failure().reason).toBe('damaged')
      expect(existsSync(inData('tenebrisona.db'))).toBe(false)
      expect(snapshot(legacy)).toEqual(before)
    }
  })
})
