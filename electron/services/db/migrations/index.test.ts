import Database from 'better-sqlite3'
import { expect, it } from 'vitest'
import { runMigrations } from './index.js'

/** A database as version 5 of the schema left it, before the notes column. */
function createOldDatabase(): Database.Database {
  const db = new Database(':memory:')
  runMigrations(db)
  db.exec(`
    ALTER TABLE investigations DROP COLUMN notes;
    DELETE FROM _migrations WHERE version > 5;
    INSERT INTO investigations (id, title, type, created_at, archived) VALUES
      (1, 'Nova Campanha', 'campaign', '2026-12-23 00:54:05', 0),
      (2, 'One-shot', 'oneshot', '2026-12-23 00:54:06', 1);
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
