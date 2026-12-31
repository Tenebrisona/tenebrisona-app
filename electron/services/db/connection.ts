import type Database from 'better-sqlite3'
import { join } from 'path'
import { app } from 'electron'
import { createBackups } from '../backup.service.js'
import type { Backups } from '../backup.service.js'
import { retryBriefly } from '../brief-retry.js'
import { coversFolder } from '../cover-files.service.js'
import { DatabaseError, isBusy, openDatabase } from './open.js'
import { applyRestore, forgetLostCovers } from './restore.js'

let db: Database.Database | null = null
let backups: { dataFolder: string; service: Backups } | null = null

export const databasePath = (): string => join(app.getPath('userData'), 'tenebrisona.db')

export function getBackups(): Backups {
  const dataFolder = app.getPath('userData')
  if (backups?.dataFolder !== dataFolder) backups = { dataFolder, service: createBackups({ dataFolder }) }
  return backups.service
}

/** Puts in place the copy that the Keeper chose before the app closed. */
function restoreChosen(path: string): boolean {
  try {
    return retryBriefly(() => applyRestore(path, () => getBackups().pathFor('restore'), `tenebrisona.db.damaged-${Date.now()}`), isBusy)
  } catch (error) {
    // Opening now could create an empty database where the old one was
    const detail = error instanceof Error ? error.message : String(error)
    throw new DatabaseError({ reason: 'unreadable', detail, path, backup: null }, error)
  }
}

/** After a failure, the next call tries to open the database again. */
export function getDb(): Database.Database {
  if (db) return db
  const path = databasePath()
  const isRestored = restoreChosen(path)
  const opened = openDatabase(path)
  if (isRestored) forgetLostCovers(opened, coversFolder())
  return (db = opened)
}

/** Without opening it. */
export const isDbOpen = (): boolean => db !== null

export function closeDb(): void {
  db?.close()
  db = null
}
