import Database from 'better-sqlite3'
import { existsSync, renameSync, rmSync } from 'fs'
import { retryBriefly } from '../brief-retry.js'
import type { DatabaseFailure } from '../../../src/shared/types/ipc.js'
import { appliedVersion, LATEST_VERSION, runMigrations } from './migrations/index.js'

export class DatabaseError extends Error {
  readonly failure: DatabaseFailure

  constructor(failure: DatabaseFailure, cause: unknown) {
    super(`The database could not be opened (${failure.reason}): ${failure.detail}`, { cause })
    this.name = 'DatabaseError'
    this.failure = failure
  }
}

/** One copy for each version of the schema, next to the database. */
export const backupPath = (path: string, version: number) => `${path}.v${version}.bak`

/** For a lock, in each attempt but the last. better-sqlite3 waits 5 s when nobody says how long. */
const FIRST_BUSY_MS = 250
const LAST_BUSY_MS = 5000

/** Windows says that a file of another process cannot be opened, and does not say that it is only busy. */
function isBusy(error: unknown): boolean {
  const code = error instanceof DatabaseError ? (error.cause as { code?: unknown } | null)?.code : undefined
  return typeof code === 'string' && /^(SQLITE_BUSY|SQLITE_LOCKED|SQLITE_CANTOPEN|EBUSY|EPERM|EACCES)/.test(code)
}

/**
 * Opens a database that is ready to use, or throws DatabaseError and leaves
 * nothing open. A database that needs migrations is copied first. One that is
 * busy is tried again: the copy of the app that just closed may still have it.
 */
export const openDatabase = (path: string, migrate: (db: Database.Database) => void = runMigrations): Database.Database =>
  retryBriefly((isLast) => openOnce(path, migrate, isLast ? LAST_BUSY_MS : FIRST_BUSY_MS), isBusy)

function openOnce(path: string, migrate: (db: Database.Database) => void, busyMs: number): Database.Database {
  let db: Database.Database | null = null
  let reason: DatabaseFailure['reason'] = 'unreadable'
  let backup: string | null = null
  try {
    db = new Database(path, { timeout: busyMs })
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    const check = db.pragma('quick_check(1)', { simple: true })
    if (check !== 'ok') throw new Error(String(check))

    const version = appliedVersion(db)
    if (version !== null && version < LATEST_VERSION) {
      reason = 'backup'
      backup = createBackup(db, path, version)
    }
    reason = 'migration'
    migrate(db)
    db.pragma(`busy_timeout = ${LAST_BUSY_MS}`)
    return db
  } catch (error) {
    db?.close()
    const detail = error instanceof Error ? error.message : String(error)
    throw new DatabaseError({ reason, detail, path, backup }, error)
  }
}

function createBackup(db: Database.Database, path: string, version: number): string {
  const target = backupPath(path, version)
  const partial = `${target}.partial`
  if (existsSync(partial)) rmSync(partial)
  // Unlike copying the file, this includes what is still in the write-ahead log
  db.prepare('VACUUM INTO ?').run(partial)
  renameSync(partial, target)
  return target
}
