import Database from 'better-sqlite3'
import { existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { userData } = vi.hoisted(() => ({ userData: { path: '' } }))
vi.mock('electron', () => ({ app: { getPath: () => userData.path }, nativeImage: {} }))
const { LATEST_VERSION, runMigrations } = await import('./migrations/index.js')
const { closeDb, getBackups, getDb } = await import('./connection.js')
const { forgetPreparedRestore, pendingPath, prepareRestore } = await import('./restore.js')

let dir: string
let path: string
const add = (db: Database.Database, title: string) => db.prepare("INSERT INTO investigations (title, type) VALUES (?, 'campaign')").run(title)
const titles = (file?: string) => {
  const db = file ? new Database(file, { readonly: true }) : getDb()
  const found = db.prepare('SELECT title FROM investigations ORDER BY id').pluck().all()
  if (file) db.close()
  return found
}
function createCopy(title: string, version = LATEST_VERSION): string {
  const file = join(dir, `${title}.db`)
  const db = new Database(file)
  runMigrations(db, version)
  add(db, title)
  db.close()
  return file
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  dir = userData.path = mkdtempSync(join(tmpdir(), 'tenebrisona-restore-'))
  path = join(dir, 'tenebrisona.db')
})
afterEach(() => {
  closeDb()
  rmSync(dir, { recursive: true, force: true })
})

it('waits for the next opening, and keeps a copy of what was there', () => {
  add(getDb(), 'Agora')
  const restoreOnOpen = prepareRestore(path, createCopy('Antes'))
  expect(titles()).toEqual(['Agora'])
  restoreOnOpen()
  closeDb()
  expect(titles()).toEqual(['Antes'])
  const [safety] = getBackups().status().copies
  expect(safety.reason).toBe('restore')
  expect(titles(getBackups().find(safety.name)!)).toEqual(['Agora'])
  expect(existsSync(pendingPath(path))).toBe(false)
  // And it is only once
  closeDb()
  expect(titles()).toEqual(['Antes'])
})

it('brings a copy of an older version up to date', () => {
  prepareRestore(path, createCopy('Velha', 5))()
  expect(titles()).toEqual(['Velha'])
})

it('sets aside a damaged database', () => {
  writeFileSync(path, 'broken '.repeat(1000))
  prepareRestore(path, createCopy('Boa'))()
  expect(titles()).toEqual(['Boa'])
  const aside = readdirSync(dir).filter((name) => name.includes('damaged')).sort()
  expect(aside.map((name) => name.replace(/\d+/, 'N'))).toEqual(['tenebrisona.db.damaged-N'])
  expect(readFileSync(join(dir, aside[0]), 'utf8')).toContain('broken')
})

it('goes on after a power cut in the middle, and never opens an empty database', () => {
  add(getDb(), 'Agora')
  closeDb()
  prepareRestore(path, createCopy('Antes'))()
  // Everything was done but the last step
  renameSync(path, join(dir, 'aside.db'))
  writeFileSync(`${path}-wal`, 'of the old one')
  expect(titles()).toEqual(['Antes'])
})

it('waits when another program has the database, and changes nothing', () => {
  add(getDb(), 'Agora')
  closeDb()
  const other = new Database(path)
  other.pragma('locking_mode = EXCLUSIVE')
  other.exec('BEGIN EXCLUSIVE')
  prepareRestore(path, createCopy('Antes'))()
  expect(() => getDb()).toThrow(/could not be opened/)
  expect(existsSync(pendingPath(path))).toBe(true)
  other.exec('ROLLBACK')
  other.close()
  expect(titles()).toEqual(['Antes'])
}, 20_000)

describe('refuses, and leaves nothing behind,', () => {
  const refuse = (file: string, reason: string) => {
    const before = readdirSync(dir).sort()
    expect(() => prepareRestore(path, file)).toThrow(reason)
    expect(readdirSync(dir).sort()).toEqual(before)
  }

  it('a file that is not a database of the app', () => {
    const text = join(dir, 'notes.db')
    writeFileSync(text, 'not a database '.repeat(500))
    refuse(text, 'invalid')
    const other = join(dir, 'other.db')
    const db = new Database(other)
    db.exec('CREATE TABLE photos (id INTEGER)')
    db.close()
    refuse(other, 'invalid')
  })

  it('one of a newer version', () => {
    const file = createCopy('Futuro')
    const db = new Database(file)
    db.prepare('INSERT INTO _migrations (version) VALUES (?)').run(LATEST_VERSION + 1)
    db.close()
    refuse(file, 'newer')
  })
})

it('forgets one that was checked and never happened', () => {
  prepareRestore(path, createCopy('Antes'))
  forgetPreparedRestore(path)
  expect(readdirSync(dir)).toEqual(['Antes.db'])
})

it('looks again for the images that are gone', () => {
  const file = createCopy('Antes')
  const db = new Database(file)
  db.exec("INSERT INTO assets (title, type, file_path, cover_file, cover_source) VALUES ('Chuva', 'ambience', '/x.mp3', 'gone.jpg', 'web')")
  db.close()
  prepareRestore(path, file)()
  expect(getDb().prepare('SELECT cover_file, cover_source FROM assets').get()).toEqual({ cover_file: null, cover_source: null })
})
