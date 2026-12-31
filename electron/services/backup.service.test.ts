import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBackups, findSurplus } from './backup.service.js'

let dir: string
let db: Database.Database
let time: Date
const at = (day: number, hour = 20) => { time = new Date(2026, 11, day, hour, 5, 9) }
const create = () => createBackups({ dataFolder: dir, now: () => time })
const files = (folder = join(dir, 'backups')) => readdirSync(folder).sort()
const change = () => db.exec("INSERT INTO notes VALUES ('x')")

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  dir = mkdtempSync(join(tmpdir(), 'tenebrisona-backup-'))
  db = new Database(join(dir, 'live.db'))
  db.exec('CREATE TABLE notes (text TEXT)')
  at(10)
})
afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

describe('the copy of the day', () => {
  it('is made when the app opens, and what was done takes its place when it closes', () => {
    const backups = create()
    backups.makeDaily(db, 'open')
    expect(files()).toEqual(['tenebrisona_2026-12-10_20-05-09_daily.db'])
    at(10, 23)
    backups.makeDaily(db, 'close')
    expect(files()).toEqual(['tenebrisona_2026-12-10_20-05-09_daily.db'])
    change()
    backups.makeDaily(db, 'close')
    expect(files()).toEqual(['tenebrisona_2026-12-10_23-05-09_daily.db'])
    const copy = new Database(join(dir, 'backups', files()[0]), { readonly: true })
    expect(copy.prepare('SELECT COUNT(*) FROM notes').pluck().get()).toBe(1)
    copy.close()
  })

  it('leaves the ones of the last 10 days of use', () => {
    const backups = create()
    for (let day = 1; day <= 14; day++) {
      at(day)
      backups.makeDaily(db, 'open')
    }
    expect(files()).toHaveLength(10)
    expect(files()[0]).toContain('2026-12-05')
  })

  it('does not stop the app when it fails, and says so until one works', () => {
    writeFileSync(join(dir, 'backups'), 'not a folder')
    const backups = create()
    expect(() => backups.makeDaily(db, 'open')).not.toThrow()
    expect(backups.status()).toMatchObject({ copies: [], hasFailed: true })
    expect(() => backups.make(db, 'delete')).toThrow()
    rmSync(join(dir, 'backups'))
    backups.make(db, 'manual')
    expect(backups.status()).toMatchObject({ copies: [{ reason: 'manual' }], hasFailed: false })
  })
})

it('tells two copies of the same second apart, and never deletes one that the Keeper made', () => {
  const backups = create()
  for (let i = 0; i < 12; i++) backups.make(db, 'manual')
  for (let i = 0; i < 12; i++) backups.make(db, 'delete')
  const { copies } = backups.status()
  expect(copies.filter(({ reason }) => reason === 'manual')).toHaveLength(12)
  expect(copies.filter(({ reason }) => reason === 'delete').map(({ name }) => name.match(/09-(\d+)_/)?.[1])).toEqual(['23', '22', '21', '20', '19'])
})

it('leaves alone what it did not make', () => {
  expect(findSurplus(['notes.txt', 'tenebrisona.db', ...Array.from({ length: 12 }, (_, i) => `photo ${i}_daily.db`)])).toEqual([])
  const backups = create()
  backups.make(db, 'manual')
  writeFileSync(join(dir, 'backups', 'secret.db'), '')
  for (const name of ['secret.db', '../live.db', 'tenebrisona_2026-12-10_20-05-09_daily.db', '']) expect(backups.find(name)).toBeNull()
  expect(backups.find('tenebrisona_2026-12-10_20-05-09_manual.db')).toBe(join(dir, 'backups', 'tenebrisona_2026-12-10_20-05-09_manual.db'))
})

describe('the other folder', () => {
  let disk: string
  beforeEach(() => {
    disk = join(dir, 'disk')
    mkdirSync(disk)
  })

  it('gets what there is and what comes later, in a folder of its own, with the same limits', async () => {
    const backups = create()
    backups.makeDaily(db, 'open')
    await backups.setMirror(disk)
    const { mirror } = backups.status()
    expect(mirror).toMatch(/Tenebrisona backups [0-9a-f]{6}$/)
    writeFileSync(join(mirror!, 'mine.txt'), '')
    for (let day = 11; day <= 24; day++) {
      at(day)
      backups.makeDaily(db, 'open')
      await backups.syncMirror()
    }
    expect(files(mirror!)).toEqual(['mine.txt', ...files()])
    await backups.setMirror(null)
    expect(backups.status().mirror).toBeNull()
    expect(files(mirror!)).toHaveLength(11)
  })

  it('says when the disk is not there, creates nothing in its place, and catches up later', async () => {
    const backups = create()
    await backups.setMirror(disk)
    const mirror = backups.status().mirror!
    rmSync(disk, { recursive: true })
    backups.make(db, 'manual')
    await backups.syncMirror()
    expect(existsSync(disk)).toBe(false)
    // Another opening of the app still knows
    expect(create().status()).toMatchObject({ mirror, hasMirrorFailed: true })
    mkdirSync(mirror, { recursive: true })
    await backups.syncMirror()
    expect(files(mirror)).toEqual(files())
    expect(backups.status().hasMirrorFailed).toBe(false)
  })
})
