import { MAX_IMAGE_BYTES, readImageInfo } from './cover-image.js'
import { boxesAt, bufferSource, containersOf, flacBlocks, id3Frames, limited, MalformedFile, oggComments, text, withFile } from './audio-container.js'
import type { ByteSource, Container } from './audio-container.js'

/** Room for the type and the description that come before an image in ID3. */
const ID3_PICTURE_HEAD = 4096

interface Picture {
  isFront: boolean
  load: () => Promise<Buffer>
}

/** APIC, or PIC in version 2.2. Null when the image cannot be found inside it. */
async function id3Picture(source: ByteSource, start: number, end: number, version: number): Promise<Picture | null> {
  const head = await source.read(start, Math.min(end - start, ID3_PICTURE_HEAD))
  const typeAt = version === 2 ? 4 : head.indexOf(0, 1) + 1
  if (typeAt === 0 || typeAt >= head.length) return null
  let at = typeAt + 1
  if (head[0] === 1 || head[0] === 2) {
    while (at + 1 < head.length && (head[at] !== 0 || head[at + 1] !== 0)) at += 2
    at += 2
  } else {
    while (at < head.length && head[at] !== 0) at++
    at++
  }
  if (at >= head.length) return null
  const length = end - start - at
  if (length > MAX_IMAGE_BYTES) return null
  return { isFront: head[typeAt] === 3, load: () => source.read(start + at, length) }
}

async function* id3Pictures(file: ByteSource): AsyncGenerator<Picture> {
  for await (const { source, start, end, version } of id3Frames(file, new Set(['APIC', 'PIC']))) {
    const picture = await id3Picture(source, start, end, version)
    if (picture) yield picture
  }
}

/** The block that FLAC and Ogg share. */
async function flacPicture(source: ByteSource, start: number, end: number): Promise<Picture> {
  const head = await source.read(start, 8)
  let at = start + 8 + head.readUInt32BE(4)
  at += 4 + (await source.read(at, 4)).readUInt32BE(0)
  const length = (await source.read(at + 16, 4)).readUInt32BE(0)
  at += 20
  if (at + length > end || length > MAX_IMAGE_BYTES) throw new MalformedFile('the image does not fit in its block')
  return { isFront: head.readUInt32BE(0) === 3, load: () => source.read(at, length) }
}

async function* flacPictures(file: ByteSource, from: number): AsyncGenerator<Picture> {
  for await (const { source, start, end } of flacBlocks(file, from, 6)) yield await flacPicture(source, start, end)
}

async function* mp4Pictures(file: ByteSource): AsyncGenerator<Picture> {
  for await (const box of boxesAt(file, ['moov', 'udta', 'meta', 'ilst', 'covr', 'data'])) {
    const length = box.end - box.start - 8
    if (length > 0 && length <= MAX_IMAGE_BYTES) yield { isFront: true, load: () => file.read(box.start + 8, length) }
  }
}

async function* oggPictures(file: ByteSource): AsyncGenerator<Picture> {
  const name = 'METADATA_BLOCK_PICTURE='
  for await (const comment of oggComments(file)) {
    if (text(comment, 0, name.length).toUpperCase() !== name) continue
    const block = Buffer.from(text(comment, name.length), 'base64')
    yield await flacPicture(bufferSource(block), 0, block.length)
  }
}

/** The front cover, or the first image that there is. */
async function choosePicture(pictures: AsyncGenerator<Picture>): Promise<Buffer | null> {
  let other: Buffer | null = null
  try {
    for await (const { isFront, load } of pictures) {
      if (!isFront && other) continue
      const image = await load()
      if (!readImageInfo(image)) continue
      if (isFront) return image
      other = image
    }
  } catch (error) {
    // What was found before the damage is still good
    if (!(error instanceof MalformedFile)) throw error
  }
  return other
}

function picturesOf(file: ByteSource, container: Container): AsyncGenerator<Picture> {
  switch (container.kind) {
    case 'id3': return id3Pictures(file)
    case 'flac': return flacPictures(file, container.start)
    case 'ogg': return oggPictures(file)
    case 'mp4': return mp4Pictures(file)
  }
}

/** The image inside an audio file, told by its bytes and not by its extension. */
export async function extractCover(source: ByteSource): Promise<Buffer | null> {
  const file = limited(source)
  for (const container of await containersOf(file)) {
    const image = await choosePicture(picturesOf(file, container))
    if (image) return image
  }
  return null
}

/** Rejects when the file cannot be read. */
export const readEmbeddedCover = (path: string): Promise<Buffer | null> => withFile(path, extractCover)
