import Database from 'better-sqlite3'
import { expect, it } from 'vitest'
import { appliedVersion, LATEST_VERSION, runMigrations } from './index.js'

/** A database as version 5 of the schema left it, before the notes column. */
function createOldDatabase(): Database.Database {
  const db = new Database(':memory:')
  runMigrations(db, 5)
  db.exec(`
    INSERT INTO investigations (id, title, type, created_at, archived) VALUES
      (1, 'Nova Campanha', 'campaign', '2026-12-23 00:54:05', 0),
      (2, 'One-shot', 'oneshot', '2026-12-23 00:54:06', 1);
    INSERT INTO assets (id, title, file_path, type, volume) VALUES (7, 'Chuva', 'C:\\sons\\chuva.mp3', 'ambience', 0.4);
  `)
  return db
}

it('adds notes without changing the existing investigations', () => {
  const db = createOldDatabase()
  runMigrations(db)
  runMigrations(db)
  expect(db.prepare('SELECT * FROM investigations ORDER BY id').all()).toEqual([
    { id: 1, title: 'Nova Campanha', type: 'campaign', created_at: '2026-12-23 00:54:05', archived: 0, notes: '' },
    { id: 2, title: 'One-shot', type: 'oneshot', created_at: '2026-12-23 00:54:06', archived: 1, notes: '' }
  ])
})

it('adds tags without changing the existing assets', () => {
  const db = createOldDatabase()
  const before = db.prepare('SELECT * FROM assets').all()
  runMigrations(db)
  expect(before).toHaveLength(1)
  expect(db.prepare('SELECT * FROM assets').all()).toEqual(before)
  expect(db.prepare('SELECT * FROM asset_tags').all()).toEqual([])
})

it('repairs a database from a test build, where version 7 was the settings table', () => {
  const db = new Database(':memory:')
  runMigrations(db, 7)
  db.exec(`
    DROP TABLE asset_tags;
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO settings (key, value) VALUES ('motion', 'full');
  `)
  runMigrations(db)
  expect(db.prepare('SELECT * FROM asset_tags').all()).toEqual([])
  expect(db.prepare('SELECT * FROM settings').all()).toEqual([{ key: 'motion', value: 'full' }])
})

it('gives a mind to the existing investigators, from any old version', () => {
  for (const version of [5, 6, 7, 8]) {
    const db = new Database(':memory:')
    runMigrations(db, version)
    db.exec(`
      INSERT INTO investigations (id, title, type) VALUES (1, 'A', 'campaign');
      INSERT INTO investigators (investigation_id, player_name, character_name, sanity, status) VALUES
        (1, 'J', 'Sã', 70, 'alive'), (1, 'J', 'Insana', 31, 'insane'), (1, 'J', 'Zerada', 0, 'alive'),
        (1, 'J', 'Morta', 45, 'dead'), (1, 'J', 'Padrão', 100, 'alive');
    `)
    runMigrations(db)
    runMigrations(db)
    const rows = db.prepare('SELECT character_name, sanity, status, mythos, day_start, day_loss, phase_json FROM investigators')
    expect(rows.raw().all()).toEqual([
      ['Sã', 70, 'alive', 0, 70, 0, '{"name":"sane"}'],
      ['Insana', 31, 'insane', 0, 31, 0, '{"name":"latent","insanity":{"type":"indefinite"}}'],
      ['Zerada', 0, 'insane', 0, 0, 0, '{"name":"permanent"}'],
      ['Morta', 45, 'dead', 0, 45, 0, '{"name":"sane"}'],
      ['Padrão', 99, 'alive', 0, 99, 0, '{"name":"sane"}']
    ])
  }
})

it('adds scenes to a database of version 9, without changing the rest', () => {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db, 9)
  db.exec(`
    INSERT INTO investigations (id, title, type) VALUES (1, 'A', 'campaign');
    INSERT INTO assets (id, title, type) VALUES (7, 'Chuva', 'ambience');
    INSERT INTO playlists (id, investigation_id, name) VALUES (3, 1, 'Noite');
    INSERT INTO playlist_items (playlist_id, asset_id) VALUES (3, 7);
  `)
  const read = () => ['investigations', 'assets', 'playlists', 'playlist_items'].map((table) => db.prepare(`SELECT * FROM ${table}`).all())
  const before = read()
  runMigrations(db, 10)
  runMigrations(db, 10)
  expect(appliedVersion(db)).toBe(10)
  expect(read()).toEqual(before)
  db.exec(`
    INSERT INTO scenes (id, investigation_id, name) VALUES (1, 1, 'Porta');
    INSERT INTO scene_steps (scene_id, position, kind, asset_id) VALUES (1, 0, 'loop_start', 7);
    INSERT INTO scene_steps (scene_id, position, kind, level) VALUES (1, 1, 'level', 3);
  `)
  const insert = (columns: string, values: string) => () =>
    db.exec(`INSERT INTO scene_steps (scene_id, position, ${columns}) VALUES (1, 2, ${values})`)
  expect(insert('kind', "'effect'")).toThrow('CHECK')
  expect(insert('kind, asset_id', "'stop_all', 7")).toThrow('CHECK')
  expect(insert('kind, level', "'level', 4")).toThrow('CHECK')
  expect(insert('kind', "'other'")).toThrow('CHECK')
})

it('ends with the same tables as a new database, from any old version', () => {
  const tables = (db: Database.Database) =>
    (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").pluck().all() as string[])
      .map((name) => [name, db.pragma(`table_info(${name})`), db.pragma(`foreign_key_list(${name})`)])
  const fresh = new Database(':memory:')
  runMigrations(fresh)
  for (let version = 0; version < LATEST_VERSION; version++) {
    const db = new Database(':memory:')
    runMigrations(db, version)
    expect(appliedVersion(db)).toBe(version)
    runMigrations(db)
    expect(tables(db), `from version ${version}`).toEqual(tables(fresh))
  }
})

it('leaves a database of a newer version of the app as it is', () => {
  const db = createOldDatabase()
  runMigrations(db)
  db.prepare('INSERT INTO _migrations (version) VALUES (?)').run(LATEST_VERSION + 1)
  runMigrations(db)
  expect(appliedVersion(db)).toBe(LATEST_VERSION + 1)
  expect(db.prepare('SELECT COUNT(*) FROM investigations').pluck().get()).toBe(2)
})

it('deletes everything that belongs to an investigation, and nothing else', () => {
  const db = createOldDatabase()
  runMigrations(db)
  db.pragma('foreign_keys = ON')
  for (const id of [1, 2]) {
    db.exec(`
      INSERT INTO investigators (investigation_id, player_name, character_name) VALUES (${id}, 'J', 'P');
      INSERT INTO playlists (id, investigation_id, name) VALUES (${id}, ${id}, 'L');
      INSERT INTO playlist_items (playlist_id, asset_id) VALUES (${id}, 7);
      INSERT INTO session_logs (investigation_id, event_type) VALUES (${id}, 'session_start');
    `)
  }
  db.exec('DELETE FROM investigations WHERE id = 1')
  for (const table of ['investigators', 'playlists', 'playlist_items', 'session_logs', 'assets']) {
    expect(db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get(), table).toBe(1)
  }
})
