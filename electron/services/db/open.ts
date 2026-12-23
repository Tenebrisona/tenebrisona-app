import Database from 'better-sqlite3'
import { existsSync, renameSync, rmSync } from 'fs'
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

/**
 * Opens a database that is ready to use, or throws DatabaseError and leaves
 * nothing open. A database that needs migrations is copied first.
 */
export function openDatabase(path: string, migrate: (db: Database.Database) => void = runMigrations): Database.Database {
  let db: Database.Database | null = null
  let reason: DatabaseFailure['reason'] = 'unreadable'
  let backup: string | null = null
  try {
    db = new Database(path)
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
