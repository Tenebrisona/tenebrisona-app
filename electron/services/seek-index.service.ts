import { randomUUID } from 'node:crypto'
import { mkdir, open, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import { decodeSeekIndex, encodeSeekIndex, MAX_SEEK_INDEX_BYTES } from '../../src/shared/seek-index.js'
import type { FileStamp } from '../../src/shared/seek-index.js'
import { resolveAudioFile } from './audio-file.service.js'

const folder = (): string => join(app.getPath('userData'), 'seek-indexes')
const pathOf = (assetId: number): string => join(folder(), `${assetId}.idx`)

async function stampOf(filePath: string): Promise<FileStamp> {
  const { size, mtimeMs } = await stat(await resolveAudioFile(filePath))
  return { fileSize: size, mtimeMs }
}

const isSame = (a: FileStamp, b: FileStamp) => a.fileSize === b.fileSize && a.mtimeMs === b.mtimeMs

/** Null when there is none, or when it is of the file as it was before. */
async function readIndex(assetId: number, stamp: FileStamp): Promise<Uint8Array<ArrayBuffer> | null> {
  const file = await open(pathOf(assetId), 'r').catch(() => null)
  if (!file) return null
  try {
    if ((await file.stat()).size > MAX_SEEK_INDEX_BYTES) return null
    const bytes = new Uint8Array(await file.readFile())
    const found = decodeSeekIndex(bytes.buffer)
    return found?.index && isSame(found.stamp, stamp) ? bytes : null
  } finally {
    await file.close()
  }
}

/** The table of a sound, or only which file is there now, for who will read it whole and make the table. */
export async function createSeekIndexResponse(assetId: number, filePath: string): Promise<Response> {
  // The page has another origin
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', 'Content-Type': 'application/octet-stream' }
  try {
    const stamp = await stampOf(filePath)
    return new Response((await readIndex(assetId, stamp).catch(() => null)) ?? encodeSeekIndex(stamp, null), { headers })
  } catch {
    return new Response(null, { status: 404, headers })
  }
}

/** False when the table is not of the file that is there now. Throws when it is not a table. */
export async function saveSeekIndex(assetId: number, filePath: string, bytes: ArrayBuffer): Promise<boolean> {
  const given = decodeSeekIndex(bytes)
  if (!given?.index) throw new TypeError('This is not a seek index')
  if (!isSame(given.stamp, await stampOf(filePath))) return false
  await mkdir(folder(), { recursive: true })
  // Half of a table never has the final name
  const partial = join(folder(), `${randomUUID()}.partial`)
  try {
    await writeFile(partial, new Uint8Array(bytes))
    await rename(partial, pathOf(assetId))
  } catch (error) {
    await rm(partial, { force: true })
    throw error
  }
  return true
}

/** The id may be of another sound one day. */
export async function deleteSeekIndex(assetId: number): Promise<void> {
  await rm(pathOf(assetId), { force: true }).catch((error) => console.error('Could not delete a seek index', error))
}
