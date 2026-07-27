import { readFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { app } from 'electron'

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
