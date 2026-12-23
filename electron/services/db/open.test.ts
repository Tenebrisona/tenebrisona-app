import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DatabaseFailure } from '../../../src/shared/types/ipc.js'

type Handler = (event: unknown) => unknown
const { handlers, userData } = vi.hoisted(() => ({ handlers: new Map<string, Handler>(), userData: { path: '' } }))
vi.mock('electron', () => ({
  app: { getPath: () => userData.path },
  ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
}))

const { appliedVersion, LATEST_VERSION, runMigrations } = await import('./migrations/index.js')
const { backupPath, DatabaseError, openDatabase } = await import('./open.js')
const { closeDb, getDb } = await import('./connection.js')
const { registerDatabaseHandlers } = await import('../../main/ipc/database.ipc.js')
registerDatabaseHandlers()
const check = () => handlers.get('database:check')!({}) as DatabaseFailure | null

let path: string
const OLD_VERSION = 5
const titles = (db: Database.Database) => db.prepare('SELECT title FROM investigations').pluck().all()

function createOldDatabase(): void {
  const db = new Database(path)
  runMigrations(db, OLD_VERSION)
  db.exec("INSERT INTO investigations (title, type) VALUES ('Máscaras', 'campaign')")
  db.close()
}

beforeEach(() => {
  userData.path = mkdtempSync(join(tmpdir(), 'tenebrisona-db-'))
  path = join(userData.path, 'tenebrisona.db')
})
afterEach(() => {
  closeDb()
  rmSync(userData.path, { recursive: true, force: true })
})

describe('openDatabase', () => {
  it('creates a new database without a backup', () => {
    const db = openDatabase(path)
    expect(appliedVersion(db)).toBe(LATEST_VERSION)
    db.close()
    expect(existsSync(backupPath(path, LATEST_VERSION))).toBe(false)
  })

  it('copies an old database before it migrates, and only then', () => {
    createOldDatabase()
    const db = openDatabase(path)
    expect(titles(db)).toEqual(['Máscaras'])
    db.close()

    const copy = new Database(backupPath(path, OLD_VERSION), { readonly: true })
    expect(appliedVersion(copy)).toBe(OLD_VERSION)
    expect(titles(copy)).toEqual(['Máscaras'])
    copy.close()

    openDatabase(path).close()
    expect(existsSync(backupPath(path, LATEST_VERSION))).toBe(false)
  })

  it('includes in the copy what is only in the write-ahead log', () => {
    const other = new Database(path)
    other.pragma('journal_mode = WAL')
    runMigrations(other, OLD_VERSION)
    other.exec("INSERT INTO investigations (title, type) VALUES ('No WAL', 'oneshot')")
    openDatabase(path).close()
    other.close()
    const copy = new Database(backupPath(path, OLD_VERSION), { readonly: true })
    expect(titles(copy)).toEqual(['No WAL'])
    copy.close()
  })

  it('closes the database and keeps the data when a migration fails halfway', () => {
    createOldDatabase()
    const failing = (db: Database.Database) => {
      runMigrations(db, OLD_VERSION + 1)
      throw new Error('no such table: x')
    }
    let failure: DatabaseFailure | undefined
    try {
      openDatabase(path, failing)
    } catch (error) {
      if (error instanceof DatabaseError) failure = error.failure
    }
    expect(failure).toEqual({
      reason: 'migration', detail: 'no such table: x', path, backup: backupPath(path, OLD_VERSION)
    })
    // Windows would refuse this if the connection had stayed open
    const db = openDatabase(path)
    expect(titles(db)).toEqual(['Máscaras'])
    expect(appliedVersion(db)).toBe(LATEST_VERSION)
    db.close()
  })

  it('does not migrate when the copy cannot be made', () => {
    createOldDatabase()
    // A folder in the place of the copy, as a full disk or a locked file would do
    mkdirSync(join(backupPath(path, OLD_VERSION), 'x'), { recursive: true })
    expect(() => openDatabase(path)).toThrow(DatabaseError)
    expect(check()).toMatchObject({ reason: 'backup', backup: null })

    const db = new Database(path)
    expect(appliedVersion(db)).toBe(OLD_VERSION)
    expect(titles(db)).toEqual(['Máscaras'])
    db.close()
  })

  it('makes the copy again when the last one was interrupted', () => {
    createOldDatabase()
    writeFileSync(`${backupPath(path, OLD_VERSION)}.partial`, 'half of a copy')
    openDatabase(path).close()
    const copy = new Database(backupPath(path, OLD_VERSION), { readonly: true })
    expect(titles(copy)).toEqual(['Máscaras'])
    copy.close()
    expect(existsSync(`${backupPath(path, OLD_VERSION)}.partial`)).toBe(false)
  })

  it('enforces the links between tables', () => {
    const db = openDatabase(path)
    expect(() => db.exec("INSERT INTO playlists (investigation_id, name) VALUES (99, 'x')")).toThrow('FOREIGN KEY')
    db.close()
  })

  it('undoes the version that failed', () => {
    const db = new Database(':memory:')
    runMigrations(db, OLD_VERSION)
    db.exec('ALTER TABLE investigations ADD COLUMN notes TEXT') // makes version 6 fail
    expect(() => runMigrations(db)).toThrow('duplicate column')
    expect(appliedVersion(db)).toBe(OLD_VERSION)
  })
})

describe('getDb', () => {
  it('reports an unreadable file every time, without changing it', () => {
    const garbage = 'isto não é um banco de dados. '.repeat(100)
    writeFileSync(path, garbage)
    for (let i = 0; i < 2; i++) {
      expect(() => getDb()).toThrow(DatabaseError)
      expect(check()).toMatchObject({ reason: 'unreadable', path, backup: null })
    }
    expect(readFileSync(path, 'utf8')).toBe(garbage)
  })

  it('works again once the file is fixed', () => {
    writeFileSync(path, 'x'.repeat(5000))
    expect(check()).toMatchObject({ reason: 'unreadable' })
    rmSync(path)
    createOldDatabase()
    expect(check()).toBeNull()
    expect(titles(getDb())).toEqual(['Máscaras'])
  })
})
