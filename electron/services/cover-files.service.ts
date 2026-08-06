import { createHash, randomUUID } from 'node:crypto'
import { access, mkdir, open, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { app, nativeImage } from 'electron'
import { MAX_IMAGE_BYTES, readImageInfo } from './cover-image.js'
import { readEmbeddedCover } from './embedded-cover.js'

/** Accepted images, by lowercase extension. An SVG can carry scripts, so it is not here. */
export const COVER_MIME_TYPES: Readonly<Record<string, string>> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
}

export const coversFolder = (): string => join(app.getPath('userData'), 'covers')

/** Serves an image of the folder of covers. `file` is only a name. */
export async function createCoverResponse(file: string): Promise<Response> {
  const type = COVER_MIME_TYPES[extname(file).toLowerCase()]
  if (!type || basename(file) !== file) return new Response(null, { status: 404 })
  try {
    const image = await readFile(join(coversFolder(), file))
    // Each image has its own name, so what a URL shows never changes
    return new Response(new Uint8Array(image), { headers: { 'Content-Type': type, 'Cache-Control': 'max-age=31536000, immutable' } })
  } catch {
    return new Response(null, { status: 404 })
  }
}

/** Enough for the largest place that shows one, on a screen with a scale of 200%. */
const MAX_SIDE = 512
const FOLDER_COVERS = ['cover', 'folder', 'front'].flatMap((name) => ['.jpg', '.jpeg', '.png', '.webp'].map((extension) => name + extension))

/** Null when it is not an accepted image, or is too big. */
export async function readImageFile(path: string): Promise<Buffer | null> {
  const file = await open(path, 'r')
  try {
    const found = await file.stat()
    if (!found.isFile() || found.size > MAX_IMAGE_BYTES) return null
    const image = await file.readFile()
    return readImageInfo(image) ? image : null
  } finally {
    await file.close()
  }
}

/** The image that programs leave beside the sounds of an album. Links are not followed. */
async function readFolderCover(folder: string): Promise<Buffer | null> {
  const items = await readdir(folder, { withFileTypes: true }).catch(() => [])
  const files = new Map(items.filter((item) => item.isFile()).map(({ name }) => [name.toLowerCase(), name]))
  for (const name of FOLDER_COVERS) {
    const found = files.get(name)
    const image = found === undefined ? null : await readImageFile(join(folder, found)).catch(() => null)
    if (image) return image
  }
  return null
}

/** `original` is where the sound came from, which is not where the library keeps its copy. Rejects when the sound cannot be read. */
export async function findLocalCover(path: string, original: string): Promise<{ image: Buffer; source: 'embedded' | 'folder' } | null> {
  const embedded = await readEmbeddedCover(path)
  if (embedded) return { image: embedded, source: 'embedded' }
  const beside = await readFolderCover(dirname(original))
  return beside && { image: beside, source: 'folder' }
}

/** Smaller, when the system can read the format: Electron does not decode every WebP. */
function shrink(image: Buffer): Buffer {
  const info = readImageInfo(image)
  if (!info) throw new TypeError('This is not an accepted image')
  if (Math.max(info.width, info.height) <= MAX_SIDE) return image
  const full = nativeImage.createFromBuffer(image)
  if (full.isEmpty()) return image
  const small = full.resize({ ...(info.width >= info.height ? { width: MAX_SIDE } : { height: MAX_SIDE }), quality: 'best' })
  return info.extension === '.jpg' ? small.toJPEG(85) : small.toPNG()
}

/** Returns the name of the image, which comes from its content: the same image is kept once. */
export async function saveCover(image: Buffer): Promise<string> {
  const small = shrink(image)
  const name = createHash('sha256').update(small).digest('hex').slice(0, 32) + readImageInfo(small)!.extension
  const folder = coversFolder()
  const path = join(folder, name)
  if (await access(path).then(() => true, () => false)) return name
  await mkdir(folder, { recursive: true })
  // Half of an image never has the final name
  const partial = join(folder, `${randomUUID()}.partial`)
  try {
    await writeFile(partial, small)
    await rename(partial, path)
  } catch (error) {
    await rm(partial, { force: true })
    throw error
  }
  return name
}

export async function deleteCover(name: string): Promise<void> {
  await rm(join(coversFolder(), basename(name)), { force: true })
}
