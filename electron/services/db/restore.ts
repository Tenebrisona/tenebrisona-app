import Database from 'better-sqlite3'
import { copyFileSync, existsSync, renameSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { appliedVersion, LATEST_VERSION } from './migrations/index.js'
import { writeSnapshot } from './snapshot.js'

/** What the next opening puts in the place of the database. */
export const pendingPath = (path: string): string => `${path}.restore`
const stagedPath = (path: string) => `${path}.restore-check`
/** SQLite keeps them beside the database, and would mix them with another one that took its name. */
const SIDECARS = ['-wal', '-shm', '-journal']
/** In every version of the app. */
const TABLES = ['investigations', 'investigators', 'assets']

/** Not a database of the app, damaged, or of a newer version of the app. */
export class RestoreRefused extends Error {
  readonly reason: 'invalid' | 'newer'

  constructor(reason: 'invalid' | 'newer', cause?: unknown) {
    super(`This copy cannot be restored: ${reason}`, { cause })
    this.name = 'RestoreRefused'
    this.reason = reason
  }
}

function discard(file: string): void {
  for (const suffix of ['', ...SIDECARS]) rmSync(file + suffix, { force: true })
}

function check(file: string): void {
  let db: Database.Database | null = null
  try {
    db = new Database(file, { fileMustExist: true })
    if (db.pragma('quick_check(1)', { simple: true }) !== 'ok') throw new RestoreRefused('invalid')
    const version = appliedVersion(db)
    const has = db.prepare("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?").pluck()
    if (version === null || TABLES.some((name) => has.get(name) !== 1)) throw new RestoreRefused('invalid')
    if (version > LATEST_VERSION) throw new RestoreRefused('newer')
    // The copy may be a file that was open: everything goes into it, and it needs nothing beside
    db.pragma('journal_mode = DELETE')
  } catch (error) {
    if (error instanceof RestoreRefused) throw error
    throw new RestoreRefused('invalid', error)
  } finally {
    db?.close()
  }
}

/** Copies and checks it, and changes nothing yet. Returns what makes it wait for the next opening. */
export function prepareRestore(path: string, source: string): () => void {
  const staged = stagedPath(path)
  discard(staged)
  try {
    copyFileSync(source, staged)
    if (existsSync(`${source}-wal`)) copyFileSync(`${source}-wal`, `${staged}-wal`)
    check(staged)
  } catch (error) {
    discard(staged)
    throw error
  }
  return () => renameSync(staged, pendingPath(path))
}

/**
 * Before the database opens. The one that is there is never lost: `safetyPath` receives a copy of it or, if
 * it cannot be read, it stays beside with another name. A power cut in the middle continues in the next opening.
 * False when there was nothing to restore.
 */
export function applyRestore(path: string, safetyPath: () => string, asideName: string): boolean {
  const pending = pendingPath(path)
  if (!existsSync(pending)) return false
  if (existsSync(path)) {
    if (saveCurrent(path, safetyPath())) rmSync(path)
    else renameSync(path, join(dirname(path), asideName))
  }
  // From here on the old one is safe, and what is left of it would damage the new one
  for (const suffix of SIDECARS) {
    if (!existsSync(path + suffix)) continue
    const aside = join(dirname(path), asideName)
    if (existsSync(aside)) renameSync(path + suffix, aside + suffix)
    else rmSync(path + suffix)
  }
  renameSync(pending, path)
  return true
}

function saveCurrent(path: string, safetyPath: string): boolean {
  let db: Database.Database | null = null
  try {
    db = new Database(path, { fileMustExist: true, timeout: 1000 })
    if (db.pragma('quick_check(1)', { simple: true }) !== 'ok') return false
    writeSnapshot(db, safetyPath)
    return true
  } catch (error) {
    // Another copy of the app may still be closing: this is tried again, and the database stays where it is
    if (/^SQLITE_(BUSY|LOCKED|CANTOPEN)/.test(String((error as { code?: unknown }).code))) throw error
    // Damaged, or without room for the copy. Set aside, it takes no more room
    console.error('Could not copy the database before restoring another', error)
    return false
  } finally {
    db?.close()
  }
}

/** A restoration that was checked and never happened leaves its copy. Once, when the app starts. */
export const forgetPreparedRestore = (path: string): void => discard(stagedPath(path))

/** The images are not in the copy. The sounds whose image was deleted meanwhile look for another one. */
export function forgetLostCovers(db: Database.Database, folder: string): void {
  const files = db.prepare('SELECT DISTINCT cover_file FROM assets WHERE cover_file IS NOT NULL').pluck().all() as string[]
  const forget = db.prepare('UPDATE assets SET cover_file = NULL, cover_source = NULL, cover_credit_json = NULL WHERE cover_file = ?')
  db.transaction(() => {
    for (const file of files) if (!existsSync(join(folder, file))) forget.run(file)
  })()
}
