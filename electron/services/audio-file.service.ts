import { createReadStream } from 'fs'
import { realpath, stat } from 'fs/promises'
import { extname, isAbsolute } from 'path'
import { Readable } from 'stream'
import { AUDIO_MIME_TYPES } from '../../src/shared/local-audio.js'

const audioMimeType = (filePath: string): string | undefined => AUDIO_MIME_TYPES[extname(filePath).toLowerCase()]

/** Resolves links and accepts only an existing audio file. Returns the real path. */
export async function resolveAudioFile(filePath: unknown): Promise<string> {
  if (typeof filePath !== 'string' || !isAbsolute(filePath)) throw new TypeError('file_path must be an absolute path')
  const resolved = await realpath(filePath)
  if (!audioMimeType(resolved)) throw new TypeError('Unsupported audio format')
  if (!(await stat(resolved)).isFile()) throw new TypeError('file_path is not a file')
  return resolved
}

type ByteRange = { start: number; end: number }

/** Reads a single `bytes=` range. Returns null when it cannot be satisfied. */
export function parseRange(header: string, size: number): ByteRange | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match || (match[1] === '' && match[2] === '')) return null
  const [, first, last] = match
  const start = first === '' ? Math.max(0, size - Number(last)) : Number(first)
  const end = first === '' || last === '' ? size - 1 : Math.min(Number(last), size - 1)
  return start <= end ? { start, end } : null
}

/**
 * Serves an audio file. Range support is what lets a media element seek, and
 * therefore loop, without loading the whole track.
 */
export async function createAudioResponse(filePath: string, rangeHeader: string | null): Promise<Response> {
  const headers = new Headers({
    // The page has another origin (file:// or the Vite server). Without this,
    // Web Audio silences the media element.
    'Access-Control-Allow-Origin': '*',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store'
  })

  let resolved: string
  let size: number
  try {
    // The file may have been moved or replaced since it was imported.
    resolved = await resolveAudioFile(filePath)
    size = (await stat(resolved)).size
  } catch {
    return new Response(null, { status: 404, headers })
  }

  const range = rangeHeader ? parseRange(rangeHeader, size) : { start: 0, end: size - 1 }
  if (!range) {
    headers.set('Content-Range', `bytes */${size}`)
    return new Response(null, { status: 416, headers })
  }

  headers.set('Content-Type', audioMimeType(resolved)!)
  headers.set('Content-Length', String(range.end - range.start + 1))
  if (rangeHeader) headers.set('Content-Range', `bytes ${range.start}-${range.end}/${size}`)

  const body = size === 0 ? null : (Readable.toWeb(createReadStream(resolved, range)) as ReadableStream<Uint8Array>)
  return new Response(body, { status: rangeHeader ? 206 : 200, headers })
}
