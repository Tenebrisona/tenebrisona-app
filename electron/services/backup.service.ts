import type Database from 'better-sqlite3'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { access, copyFile, mkdir, readdir, rename, rm } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { writeSnapshot } from './db/snapshot.js'
import type { BackupCopy, BackupReason, BackupStatus } from '../../src/shared/types/backup.types.js'

/** The newest ones that stay. A copy that the Keeper asked for only goes away by their hand. */
const KEPT: Record<BackupReason, number> = { daily: 10, delete: 5, restore: 3, manual: Infinity }
const NAME = /^tenebrisona_(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})(?:-(\d+))?_(daily|manual|delete|restore)\.db$/

const two = (value: number) => String(value).padStart(2, '0')
/** In the time of the computer, for who reads the folder. */
const dayOf = (at: Date) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
const timeOf = (at: Date) => [at.getHours(), at.getMinutes(), at.getSeconds()].map(two).join('-')

interface Named {
  name: string
  day: string
  at: Date
  reason: BackupReason
}

/** Null for a file that is not a copy made by the app. */
function parseName(name: string): Named | null {
  const match = NAME.exec(name)
  if (!match) return null
  const [, day, hours, minutes, seconds, , reason] = match
  return { name, day, at: new Date(`${day}T${hours}:${minutes}:${seconds}`), reason: reason as BackupReason }
}

/** Newest first. Two of the same second are told apart by their number. */
const sortNewest = (names: string[]): Named[] =>
  names.map(parseName).filter((copy) => copy !== null)
    .sort((a, b) => b.at.getTime() - a.at.getTime() || b.name.localeCompare(a.name, 'en', { numeric: true }))

/** The ones that give room to the others: of each day, only the last daily one stays. */
export function findSurplus(names: string[]): string[] {
  const days = new Set<string>()
  const counts = new Map<BackupReason, number>()
  return sortNewest(names).filter(({ day, reason }) => {
    if (reason === 'daily') {
      if (days.has(day)) return true
      days.add(day)
    }
    const count = (counts.get(reason) ?? 0) + 1
    counts.set(reason, count)
    return count > KEPT[reason]
  }).map(({ name }) => name)
}

interface BackupOptions {
  /** Of the data of the app. */
  dataFolder: string
  now?: () => Date
}

/** Outside the database, because it must be known when the database does not open, and must not go back in time with it. */
interface Config {
  mirror: string | null
  hasMirrorFailed: boolean
}

export type Backups = ReturnType<typeof createBackups>

/**
 * Copies of the database, in the folder of the app and, if the Keeper wants, in another one. They have
 * everything but the files: the sounds, the images and the settings of the system stay where they are.
 */
export function createBackups({ dataFolder, now = () => new Date() }: BackupOptions) {
  const folder = join(dataFolder, 'backups')
  const configFile = join(dataFolder, 'backups.json')
  let hasFailed = false
  /** How much had changed in the connection when the last copy was made. */
  let changesInCopy: { db: Database.Database; changes: number } | null = null
  let last: Promise<unknown> = Promise.resolve()

  const readConfig = (): Config => {
    try {
      const { mirror, hasMirrorFailed } = JSON.parse(readFileSync(configFile, 'utf8')) as Record<string, unknown>
      if (typeof mirror === 'string' && isAbsolute(mirror)) return { mirror, hasMirrorFailed: hasMirrorFailed === true }
    } catch {
      // There is none yet, or it was cut in the middle
    }
    return { mirror: null, hasMirrorFailed: false }
  }
  const writeConfig = (config: Config) => {
    writeFileSync(`${configFile}.partial`, JSON.stringify(config))
    renameSync(`${configFile}.partial`, configFile)
  }

  const names = (): string[] => {
    try {
      return readdirSync(folder)
    } catch {
      return []
    }
  }
  const changesOf = (db: Database.Database) => db.prepare('SELECT total_changes()').pluck().get() as number

  /** For a copy made now. It comes after every other one of the same second, or it would be taken for an older one. */
  function pathFor(reason: BackupReason): string {
    mkdirSync(folder, { recursive: true })
    const at = now()
    const stamp = `${dayOf(at)}_${timeOf(at)}`
    const numbers = names().map((name) => NAME.exec(name)).filter((match) => match && `${match[1]}_${match.slice(2, 5).join('-')}` === stamp)
      .map((match) => Number(match![5] ?? 0))
    const number = numbers.length > 0 ? Math.max(...numbers) + 1 : 0
    return join(folder, `tenebrisona_${stamp}${number > 0 ? `-${number}` : ''}_${reason}.db`)
  }

  function make(db: Database.Database, reason: BackupReason): void {
    writeSnapshot(db, pathFor(reason))
    changesInCopy = { db, changes: changesOf(db) }
    hasFailed = false
    for (const name of findSurplus(names())) rmSync(join(folder, name), { force: true })
  }

  async function copyToMirror(mirror: string): Promise<void> {
    // It is not created again: a disk that is not connected would get a folder in its place
    await access(mirror)
    const there = await readdir(mirror)
    const surplus = new Set(findSurplus([...new Set([...there, ...names()])]))
    for (const { name } of sortNewest(names()).reverse()) {
      if (there.includes(name) || surplus.has(name)) continue
      const partial = join(mirror, `${name}.partial`)
      try {
        await copyFile(join(folder, name), partial)
        await rename(partial, join(mirror, name))
      } catch (error) {
        await rm(partial, { force: true }).catch(() => {})
        throw error
      }
    }
    for (const name of there) if (surplus.has(name)) await rm(join(mirror, name), { force: true })
  }

  /** Brings the other folder up to date, one time after the other. Never rejects: the status tells. */
  function syncMirror(): Promise<void> {
    const sync = last.then(async () => {
      const { mirror, hasMirrorFailed } = readConfig()
      if (mirror === null) return
      let failed = false
      try {
        await copyToMirror(mirror)
      } catch (error) {
        failed = true
        console.error('Could not copy the backups to the other folder', error)
      }
      // The Keeper may have chosen another one meanwhile
      if (failed !== hasMirrorFailed && readConfig().mirror === mirror) writeConfig({ mirror, hasMirrorFailed: failed })
    }).catch((error: unknown) => console.error('Could not save how the backup went', error))
    last = sync
    return sync
  }

  return {
    folder,
    pathFor,
    syncMirror,

    hasMirror: (): boolean => readConfig().mirror !== null,

    status(): BackupStatus {
      const copies = sortNewest(names()).flatMap(({ name, at, reason }): BackupCopy[] => {
        const file = statSync(join(folder, name), { throwIfNoEntry: false })
        return file ? [{ name, madeAt: at.toISOString(), reason, bytes: file.size }] : []
      })
      return { copies, hasFailed, ...readConfig() }
    },

    /** Throws when it cannot be made. The other folder is up to `syncMirror`. */
    make,

    /**
     * The copy of the day: one when the app opens, for a day that ends in a power cut, and one when it closes, with what
     * was done, which takes its place. Never throws: without a copy, the session must open anyway.
     */
    makeDaily(db: Database.Database, when: 'open' | 'close'): void {
      try {
        const today = dayOf(now())
        const hasOne = names().some((name) => {
          const copy = parseName(name)
          return copy?.reason === 'daily' && copy.day === today
        })
        const isSame = changesInCopy?.db === db && changesInCopy.changes === changesOf(db)
        if (when === 'open' ? hasOne : hasOne && isSame) return
        make(db, 'daily')
      } catch (error) {
        hasFailed = true
        console.error('Could not make the daily backup', error)
      }
    },

    /** The path of a copy, by its name. Null when there is none: the name comes from the page. */
    find(name: string): string | null {
      return parseName(name) && names().includes(name) ? join(folder, name) : null
    },

    /** Makes a folder of its own inside this one, so that the copies of two computers never mix. Null for none. */
    async setMirror(parent: string | null): Promise<void> {
      if (parent === null) return writeConfig({ mirror: null, hasMirrorFailed: false })
      const mirror = join(parent, `Tenebrisona backups ${randomBytes(3).toString('hex')}`)
      await mkdir(mirror)
      writeConfig({ mirror, hasMirrorFailed: false })
      await syncMirror()
    }
  }
}
