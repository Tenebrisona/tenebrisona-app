import type Database from 'better-sqlite3'
import { closeSync, fsyncSync, openSync, renameSync, rmSync } from 'node:fs'

/** Half of a copy never has the final name. */
const partialOf = (target: string) => `${target}.partial`

/** A whole copy of an open database, in one file. Unlike copying the file, this includes what is still in the write-ahead log. */
export function writeSnapshot(db: Database.Database, target: string): void {
  const partial = partialOf(target)
  rmSync(partial, { force: true })
  try {
    db.prepare('VACUUM INTO ?').run(partial)
    // VACUUM INTO does not promise that the file reached the disk
    const file = openSync(partial, 'r+')
    try {
      fsyncSync(file)
    } finally {
      closeSync(file)
    }
    renameSync(partial, target)
  } catch (error) {
    rmSync(partial, { force: true })
    throw error
  }
}
