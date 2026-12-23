import type Database from 'better-sqlite3'
import { join } from 'path'
import { app } from 'electron'
import { openDatabase } from './open.js'

let db: Database.Database | null = null

/** After a failure, the next call tries to open the database again. */
export function getDb(): Database.Database {
  db ??= openDatabase(join(app.getPath('userData'), 'tenebrisona.db'))
  return db
}

export function closeDb(): void {
  db?.close()
  db = null
}
