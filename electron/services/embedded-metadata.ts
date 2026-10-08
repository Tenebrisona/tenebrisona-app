import { boxesAt, containersOf, commentsIn, flacBlocks, id3Frames, limited, MalformedFile, oggComments, text, withFile } from './audio-container.js'
import type { ByteSource, Container } from './audio-container.js'
import { MAX_BPM, MIN_BPM, parseMusicalKey } from '../../src/shared/harmony.js'
import type { MusicalKey } from '../../src/shared/harmony.js'

/** What the file says about itself. Null is what it does not say, or says in a way that the app cannot use. */
export interface EmbeddedMetadata {
  title: string | null
  artist: string | null
  album: string | null
  bpm: number | null
  key: MusicalKey | null
}

export const NO_METADATA: Readonly<EmbeddedMetadata> = { title: null, artist: null, album: null, bpm: null, key: null }

/** In bytes. More than this is not the name of anything. */
const MAX_VALUE = 8192
const MAX_LENGTH = 200

type Field = keyof EmbeddedMetadata
type Found = [field: Field, value: string]

// The names of version 2.2, and then the ones of the others
const ID3_FIELDS = new Map<string, Field>([
  ['TT2', 'title'], ['TP1', 'artist'], ['TAL', 'album'], ['TBP', 'bpm'], ['TKE', 'key'],
  ['TIT2', 'title'], ['TPE1', 'artist'], ['TALB', 'album'], ['TBPM', 'bpm'], ['TKEY', 'key']
])
const COMMENT_FIELDS = new Map<string, Field>([
  ['TITLE', 'title'], ['ARTIST', 'artist'], ['ALBUM', 'album'], ['BPM', 'bpm'], ['TEMPO', 'bpm'], ['INITIALKEY', 'key'], ['KEY', 'key']
])
const MP4_FIELDS = new Map<string, Field>([['\xa9nam', 'title'], ['\xa9ART', 'artist'], ['\xa9alb', 'album'], ['tmpo', 'bpm']])

/** The first byte says how the rest is written. */
function decodeId3(bytes: Buffer): string {
  const body = bytes.subarray(1)
  switch (bytes[0]) {
    case 1: {
      const isBigEndian = body[0] === 0xfe && body[1] === 0xff
      // The mark goes away by itself. Some programs forget it, and are of Windows
      return new TextDecoder(isBigEndian ? 'utf-16be' : 'utf-16le').decode(body)
    }
    case 2: return new TextDecoder('utf-16be').decode(body)
    case 3: return new TextDecoder().decode(body)
    default: return text(body)
  }
}

async function* id3Texts(file: ByteSource): AsyncGenerator<Found> {
  for await (const { id, source, start, end } of id3Frames(file, new Set(ID3_FIELDS.keys()))) {
    if (end - start > 1 && end - start <= MAX_VALUE) yield [ID3_FIELDS.get(id)!, decodeId3(await source.read(start, end - start))]
  }
}

async function* commentTexts(comments: AsyncGenerator<Buffer>): AsyncGenerator<Found> {
  for await (const comment of comments) {
    if (comment.length > MAX_VALUE) continue
    const equals = comment.indexOf('=')
    const field = COMMENT_FIELDS.get(text(comment, 0, Math.max(0, equals)).toUpperCase())
    if (field) yield [field, comment.toString('utf8', equals + 1)]
  }
}

async function* flacTexts(file: ByteSource, from: number): AsyncGenerator<Found> {
  for await (const block of flacBlocks(file, from, 4)) yield* commentTexts(commentsIn(block))
}

async function* mp4Texts(file: ByteSource): AsyncGenerator<Found> {
  for (const [name, field] of MP4_FIELDS) {
    for await (const { start, end } of boxesAt(file, ['moov', 'udta', 'meta', 'ilst', name, 'data'])) {
      // The type and the language come first
      if (end - start <= 8 || end - start > MAX_VALUE) continue
      const value = await file.read(start + 8, end - start - 8)
      yield [field, field === 'bpm' ? String(value.readUIntBE(0, Math.min(value.length, 4))) : value.toString('utf8')]
    }
  }
}

function textsOf(file: ByteSource, container: Container): AsyncGenerator<Found> {
  switch (container.kind) {
    case 'id3': return id3Texts(file)
    case 'flac': return flacTexts(file, container.start)
    case 'ogg': return commentTexts(oggComments(file))
    case 'mp4': return mp4Texts(file)
  }
}

/** One line, without what no screen can show. Only the first of many values, which ID3 separates with a zero. */
const clean = (value: string): string =>
  value.replace(/^[\uFEFF\0]+/, '').split('\0')[0].replace(/[\p{Cc}\p{Cf}\uFFFD\s]+/gu, ' ').trim().slice(0, MAX_LENGTH).trim()

function parseBpm(value: string): number | null {
  const bpm = Math.round(Number(value.replace(',', '.')) * 100) / 100
  return bpm >= MIN_BPM && bpm <= MAX_BPM ? bpm : null
}

function put(metadata: EmbeddedMetadata, [field, value]: Found): void {
  if (metadata[field] !== null) return
  const line = clean(value)
  if (field === 'bpm') metadata.bpm = parseBpm(line)
  else if (field === 'key') metadata.key = parseMusicalKey(line)
  else metadata[field] = line || null
}

export async function extractMetadata(source: ByteSource): Promise<EmbeddedMetadata> {
  const file = limited(source)
  const metadata: EmbeddedMetadata = { ...NO_METADATA }
  try {
    for (const container of await containersOf(file)) {
      try {
        for await (const found of textsOf(file, container)) put(metadata, found)
      } catch (error) {
        // What was found before the damage is still good
        if (!(error instanceof MalformedFile)) throw error
      }
    }
  } catch (error) {
    if (!(error instanceof MalformedFile)) throw error
  }
  return metadata
}

/** Rejects when the file cannot be read. */
export const readEmbeddedMetadata = (path: string): Promise<EmbeddedMetadata> => withFile(path, extractMetadata)
