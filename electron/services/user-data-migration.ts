import Database from 'better-sqlite3'
import { createHash } from 'crypto'
import {
  appendFileSync, closeSync, constants, fsyncSync, mkdirSync, openSync, readdirSync, readlinkSync, readSync,
  realpathSync, renameSync, rmSync, statSync, writeSync
} from 'fs'
import { basename, dirname, extname, isAbsolute, join, relative } from 'path'

/** The folder of the data, in development and in the installed app. */
export const DATA_FOLDER = 'Tenebrisona'
/** The folder until version 0.0.0, when Electron took the name from package.json. */
export const LEGACY_DATA_FOLDER = 'tenebrisona-app'

const DATABASE = 'tenebrisona.db'
/** The old database exactly as it was, before the paths of the sounds changed. */
export const LEGACY_BACKUP = `${DATABASE}.before-0.1.0.bak`
export const MIGRATION_LOG = 'migration.log'
const STAGING = 'migration-partial'
const AUDIO_FOLDERS = ['downloads', 'library']
const CHUNK = 1024 * 1024
/** libuv opens the file for this process alone. Only Windows has it. */
const EXCLUSIVE = process.platform === 'win32' ? 0x10000000 : 0

export type MigrationFailureReason = 'in-use' | 'disk-full' | 'damaged' | 'other'

export class UserDataMigrationError extends Error {
  readonly reason: MigrationFailureReason

  constructor(reason: MigrationFailureReason, detail: string, cause?: unknown) {
    super(detail, { cause })
    this.name = 'UserDataMigrationError'
    this.reason = reason
  }
}

type Counts = Record<string, number>
export type MigrationResult = { migrated: false } | { migrated: true; rows: Counts; files: number; missing: string[] }

/**
 * Copies the data of the old folder to the new one, when only the old one has a
 * database. The old folder is never written to, not even by SQLite. The database
 * gets its final name last: until then, the next start tries everything again.
 */
export function migrateUserData(legacyDir: string, dataDir: string): MigrationResult {
  try {
    if (hasFile(join(dataDir, DATABASE)) || !hasFile(join(legacyDir, DATABASE))) return { migrated: false }
    const result = copyUserData(legacyDir, dataDir)
    log(dataDir, { event: 'migrated', from: legacyDir, ...result })
    return result
  } catch (error) {
    const failure = asMigrationError(error)
    log(dataDir, { event: 'failed', from: legacyDir, reason: failure.reason, detail: failure.message })
    throw failure
  }
}

function copyUserData(legacyDir: string, dataDir: string): MigrationResult {
  mkdirSync(dataDir, { recursive: true })
  const staging = join(dataDir, STAGING)
  rmSync(staging, { recursive: true, force: true })
  mkdirSync(staging)
  refuseIfRunning(legacyDir)
  // Held until the end, so that the old app cannot open and save something that would stay behind
  const source = openSource(join(legacyDir, DATABASE))
  try {
    const staged = join(staging, DATABASE)
    copyDatabase(source, legacyDir, staged)
    const db = new Database(staged)
    let rows: Counts
    let moved: ReturnType<typeof moveAudio>
    const backup = join(staging, LEGACY_BACKUP)
    const final = join(staging, 'final.db')
    try {
      rows = verify(db)
      if (!('investigations' in rows)) throw new UserDataMigrationError('damaged', 'The old database has no tables')
      db.prepare('VACUUM INTO ?').run(backup)
      moved = moveAudio(db, legacyDir, dataDir, staging)
      db.prepare('VACUUM INTO ?').run(final)
    } finally {
      db.close()
    }
    for (const copy of [backup, final]) verifyCopy(copy, rows)

    for (const name of readdirSync(legacyDir)) {
      if (name.startsWith(`${DATABASE}.`) && name.endsWith('.bak')) copyInto(join(legacyDir, name), join(dataDir, name), staging)
    }
    rename(backup, join(dataDir, LEGACY_BACKUP))
    // Left by a database that is gone, they would be applied to this one
    for (const suffix of ['-wal', '-shm', '-journal']) rmSync(join(dataDir, DATABASE + suffix), { force: true })
    rename(final, join(dataDir, DATABASE))
    return { migrated: true, rows, ...moved }
  } finally {
    closeSync(source)
    try {
      rmSync(staging, { recursive: true, force: true })
    } catch {
      // Only leftovers: the next attempt removes them, and the result is already decided
    }
  }
}

/** Byte by byte: SQLite would create or delete files next to the database it opens. */
function copyDatabase(source: number, legacyDir: string, staged: string): void {
  const sidecars = ['-wal', '-journal'].filter((suffix) => hasFile(join(legacyDir, DATABASE + suffix)))
  const state = () => ['', ...sidecars].map((suffix) => {
    const { size, mtimeMs } = statSync(join(legacyDir, DATABASE + suffix))
    return `${size}:${mtimeMs}`
  }).join()
  const before = state()
  copyVerified(source, staged)
  for (const suffix of sidecars) copyFile(join(legacyDir, DATABASE + suffix), staged + suffix)
  if (state() !== before) throw new UserDataMigrationError('in-use', 'The old database changed during the copy')
}

/** Copies the sounds kept in the old folder and points the library to the copies. */
function moveAudio(db: Database.Database, legacyDir: string, dataDir: string, staging: string): { files: number; missing: string[] } {
  // The library stores real paths, which can be written differently from the folder of the system
  const legacyRoots = [legacyDir, realpathSync.native(legacyDir)]
  const dataRoot = realpathSync.native(dataDir)
  const copies = new Map<string, string>()
  const key = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path)
  const copy = (path: string): string => {
    const known = copies.get(key(path))
    if (known) return known
    const target = copyInto(join(legacyDir, path), join(dataRoot, path), staging)
    copies.set(key(path), target)
    return target
  }

  for (const folder of AUDIO_FOLDERS) {
    if (!hasFolder(join(legacyDir, folder))) continue
    for (const entry of readdirSync(join(legacyDir, folder), { recursive: true, withFileTypes: true })) {
      if (entry.isFile()) copy(relative(legacyDir, join(entry.parentPath, entry.name)))
    }
  }

  const missing: string[] = []
  const assets = db.prepare('SELECT id, file_path FROM assets WHERE file_path IS NOT NULL').all() as { id: number; file_path: string }[]
  const update = db.prepare('UPDATE assets SET file_path = ? WHERE id = ?')
  db.transaction(() => {
    for (const { id, file_path } of assets) {
      const path = legacyRoots.map((root) => relative(root, file_path)).find(isInside)
      if (path === undefined) continue
      // Already lost before the update: the library keeps saying where it was
      if (hasFile(join(legacyDir, path))) update.run(copy(path), id)
      else missing.push(file_path)
    }
  })()
  return { files: copies.size, missing }
}

const isInside = (path: string) => path !== '' && !isAbsolute(path) && !/^\.\.(?:[\\/]|$)/.test(path)

/** Copies a file to its place, all or nothing, and returns the place. A different file already there stays. */
function copyInto(from: string, to: string, staging: string): string {
  const partial = join(staging, 'file')
  const hash = copyFile(from, partial)
  mkdirSync(dirname(to), { recursive: true })
  const extension = extname(to)
  let target = to
  for (let i = 1; hasFile(target); i++) {
    if (hashFile(target) === hash) {
      rmSync(partial)
      return target
    }
    target = join(dirname(to), `${basename(to, extension)} (${i})${extension}`)
  }
  rename(partial, target)
  return target
}

function copyFile(from: string, to: string): string {
  const source = openSource(from)
  try {
    return copyVerified(source, to)
  } finally {
    closeSync(source)
  }
}

/** Copies an open file, reads the copy again to compare, and returns its hash. */
function copyVerified(source: number, to: string): string {
  const target = openSync(to, 'w')
  let hash: string
  try {
    hash = readAll(source, (chunk) => {
      for (let written = 0; written < chunk.length;) written += writeSync(target, chunk, written)
    })
    fsyncSync(target)
  } finally {
    closeSync(target)
  }
  if (hashFile(to) !== hash) throw new UserDataMigrationError('other', `The copy is different from the original: ${to}`)
  return hash
}

function hashFile(path: string): string {
  const file = openSync(path, 'r')
  try {
    return readAll(file)
  } finally {
    closeSync(file)
  }
}

function readAll(file: number, onChunk?: (chunk: Buffer) => void): string {
  const hash = createHash('sha256')
  const buffer = Buffer.allocUnsafe(CHUNK)
  for (let position = 0; ;) {
    const size = readSync(file, buffer, 0, CHUNK, position)
    if (size === 0) return hash.digest('hex')
    const chunk = buffer.subarray(0, size)
    hash.update(chunk)
    onChunk?.(chunk)
    position += size
  }
}

function verifyCopy(path: string, expected: Counts): void {
  const db = new Database(path, { readonly: true })
  try {
    const rows = verify(db)
    if (JSON.stringify(rows) !== JSON.stringify(expected)) {
      throw new UserDataMigrationError('other', `The copy has ${JSON.stringify(rows)} instead of ${JSON.stringify(expected)}`)
    }
  } finally {
    db.close()
  }
  // VACUUM INTO does not promise that the file reached the disk
  const file = openSync(path, 'r+')
  try {
    fsyncSync(file)
  } finally {
    closeSync(file)
  }
}

/** Checks the whole database and counts the rows of each table. */
function verify(db: Database.Database): Counts {
  const check = db.pragma('quick_check(1)', { simple: true })
  if (check !== 'ok') throw new UserDataMigrationError('damaged', String(check))
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").pluck().all() as string[]
  return Object.fromEntries(tables.map((name) =>
    [name, db.prepare(`SELECT COUNT(*) FROM "${name.replaceAll('"', '""')}"`).pluck().get() as number]))
}

/** On Windows this fails while any program has the file open, as an old copy of the app does. */
const openSource = (path: string) => retry(() => openSync(path, constants.O_RDONLY | EXCLUSIVE))
const rename = (from: string, to: string) => retry(() => renameSync(from, to))

/** An antivirus or an indexer holds a file for a moment. */
function retry<T>(action: () => T): T {
  for (let attempt = 1; ; attempt++) {
    try {
      return action()
    } catch (error) {
      if (attempt === 10 || !['EBUSY', 'EPERM', 'EACCES'].includes(codeOf(error))) throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200)
    }
  }
}

/** Outside Windows no file is locked, but Chromium leaves a link with the process that uses the folder. */
function refuseIfRunning(legacyDir: string): void {
  if (process.platform === 'win32') return
  let pid: number
  try {
    pid = Number(readlinkSync(join(legacyDir, 'SingletonLock')).split('-').pop())
    process.kill(pid, 0)
  } catch (error) {
    // No link, or a link left by a process that ended
    if (codeOf(error) !== 'EPERM') return
  }
  throw new UserDataMigrationError('in-use', 'The old app is running')
}

/** Only a file that does not exist counts as absent: one that cannot be read must not look like a first run. */
const hasFile = (path: string) => statOf(path)?.isFile() ?? false
const hasFolder = (path: string) => statOf(path)?.isDirectory() ?? false
function statOf(path: string) {
  try {
    return statSync(path)
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(codeOf(error))) return null
    throw error
  }
}

const codeOf = (error: unknown) => (error instanceof Error && 'code' in error ? String(error.code) : '')

function asMigrationError(error: unknown): UserDataMigrationError {
  if (error instanceof UserDataMigrationError) return error
  const code = codeOf(error)
  const reason = code === 'EBUSY' ? 'in-use'
    : ['ENOSPC', 'EDQUOT', 'SQLITE_FULL'].includes(code) ? 'disk-full'
      : code.startsWith('SQLITE_CORRUPT') || code === 'SQLITE_NOTADB' ? 'damaged'
        : 'other'
  return new UserDataMigrationError(reason, error instanceof Error ? error.message : String(error), error)
}

function log(dataDir: string, entry: Record<string, unknown>): void {
  try {
    mkdirSync(dataDir, { recursive: true })
    appendFileSync(join(dataDir, MIGRATION_LOG), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`)
  } catch (error) {
    // On a full disk there is no log, but the user still gets the message
    console.error('Could not write the migration log', error)
  }
}

const ADVICE: Record<MigrationFailureReason, string> = {
  'in-use': 'Os dados estão em uso, provavelmente pela versão antiga do app. Feche-a, espere alguns segundos e abra o Tenebrisona de novo.',
  'disk-full': 'Não há espaço livre no disco para a cópia. Libere espaço e abra o Tenebrisona de novo.',
  damaged: 'O banco de dados antigo está danificado. Se houver na pasta antiga uma cópia "tenebrisona.db.vN.bak", feche o app, guarde o "tenebrisona.db" e os arquivos "-wal" e "-shm" em outro lugar e renomeie a cópia para "tenebrisona.db". Para começar do zero, renomeie a pasta antiga.',
  other: 'Confira se você tem acesso às duas pastas e abra o Tenebrisona de novo.'
}

/** What the user reads when the app cannot start with the old data. */
export function migrationFailureText({ reason, message }: UserDataMigrationError, legacyDir: string, dataDir: string): string {
  return [
    'O app vai fechar para não abrir sem as suas investigações. Os dados antigos continuam intactos.',
    ADVICE[reason],
    `Pasta antiga: ${legacyDir}\nPasta nova: ${dataDir}`,
    `Detalhe técnico: ${message}`
  ].join('\n\n')
}
