import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, readdir, realpath, rename, rm, stat } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { AssetRepo } from './db/repositories/asset.repo.js'
import { t } from '../../src/shared/i18n/index.js'

/** Network drives take long to answer, and each question holds a thread. */
const CHECKS_AT_ONCE = 16
/** Someone who picks the root of a disk would wait for minutes. */
export const MAX_SEARCHED_ITEMS = 200_000

/** Null when there is no file at the path, or when it cannot be reached. */
async function sizeOf(path: string): Promise<number | null> {
  try {
    const found = await stat(path)
    return found.isFile() ? found.size : null
  } catch {
    return null
  }
}

/** Finds out which files of the library are where they should be. */
export async function checkLibraryFiles(): Promise<void> {
  const waiting = AssetRepo.getAll().flatMap(({ id, file_path }) => (file_path === null ? [] : [{ id, file_path }]))
  const checks: { id: number; file_path: string; size: number | null }[] = []
  const work = async () => {
    for (let next = waiting.pop(); next; next = waiting.pop()) checks.push({ ...next, size: await sizeOf(next.file_path) })
  }
  await Promise.all(Array.from({ length: CHECKS_AT_ONCE }, work))
  AssetRepo.saveFileChecks(checks)
}

/** Both paths must already be resolved. */
export function isInside(folder: string, path: string): boolean {
  const way = relative(folder, path)
  return way !== '' && !isAbsolute(way) && way.split(/[\\/]/)[0] !== '..'
}

async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

export interface PreparedFile {
  /** Where the library will read the file. */
  path: string
  size: number
  /** Made now by this import, so it has to go if the import fails. */
  isFreshCopy: boolean
}

/**
 * Decides which file the library will use: the original, or a copy in `folder`.
 * The name of a copy comes from its content, so a file imported again finds the
 * same copy, even after the setting changes. The original is only read.
 */
export async function prepareFile(original: string, { folder, copy }: { folder: string; copy: boolean }): Promise<PreparedFile> {
  const { size } = await stat(original)
  const asIs = { path: original, size, isFreshCopy: false }
  if (AssetRepo.getByPath(original)) return asIs
  // Reading the whole file only pays off if it can have a copy
  if (!copy && !AssetRepo.hasFileSize(size)) return asIs

  await mkdir(folder, { recursive: true })
  const library = await realpath(folder)
  if (isInside(library, original)) return asIs
  const extension = extname(original)
  const name = basename(original, extension).slice(0, 80)
  const path = join(library, `${name}-${(await hashFile(original)).slice(0, 16)}${extension.toLowerCase()}`)
  if (!copy && !AssetRepo.getByPath(path)) return asIs
  // Also brings back the copy of an asset that lost it
  if ((await sizeOf(path)) === size) return { path, size, isFreshCopy: false }

  // Half of a copy never has the final name
  const partial = join(library, `${randomUUID()}.partial`)
  try {
    await copyFile(original, partial)
    await rename(partial, path)
  } catch (error) {
    await rm(partial, { force: true })
    // Windows refuses to replace a file that another import of the same sound has just put there
    if ((await sizeOf(path)) !== size) throw error
    return { path, size, isFreshCopy: false }
  }
  return { path, size, isFreshCopy: true }
}

/** A sound that the app already has, under another path, with the same content. */
export async function findSameFile(path: string): Promise<PreparedFile | null> {
  const { size } = await stat(path)
  if (AssetRepo.getByPath(path) || !AssetRepo.hasFileSize(size)) return null
  const hash = await hashFile(path)
  for (const { file_path, file_size } of AssetRepo.getAll()) {
    if (file_path === null || file_size !== size || (await sizeOf(file_path)) !== size) continue
    if ((await hashFile(file_path)) === hash) return { path: file_path, size, isFreshCopy: false }
  }
  return null
}

export async function discardFreshCopies(files: PreparedFile[]): Promise<void> {
  for (const { path, isFreshCopy } of files) {
    // Another import may have started to use it meanwhile
    if (isFreshCopy && !AssetRepo.getByPath(path)) await rm(path, { force: true })
  }
}

/** Names compare as the system does, and as macOS writes accents too. */
export const nameKey = (path: string): string => {
  const name = basename(path.replaceAll('\\', '/')).normalize('NFC')
  return process.platform === 'win32' ? name.toLowerCase() : name
}

export interface FoundFile {
  path: string
  size: number
}

/** Every file in the folder, at any depth, with one of the names. Links are not followed. */
export async function findByName(folder: string, names: ReadonlySet<string>): Promise<Map<string, FoundFile[]>> {
  const found = new Map<string, FoundFile[]>()
  const waiting = [await realpath(folder)]
  let count = 0
  for (let current = waiting.pop(); current !== undefined; current = waiting.pop()) {
    const items = await readdir(current, { withFileTypes: true }).catch(() => [])
    count += items.length
    if (count > MAX_SEARCHED_ITEMS) throw new Error(t('system.tooManyFiles'))
    for (const item of items) {
      const path = join(current, item.name)
      if (item.isDirectory()) waiting.push(path)
      else if (item.isFile() && names.has(nameKey(item.name))) {
        const size = await sizeOf(path)
        if (size !== null) found.set(nameKey(item.name), [...(found.get(nameKey(item.name)) ?? []), { path, size }])
      }
    }
  }
  return found
}
