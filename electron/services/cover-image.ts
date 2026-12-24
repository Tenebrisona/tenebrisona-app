export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
/** A small file can declare an image that would take gigabytes of memory to draw. */
const MAX_PIXELS = 40_000_000

export type ImageExtension = '.jpg' | '.png' | '.webp'

export interface ImageInfo {
  extension: ImageExtension
  width: number
  height: number
}

function jpegSize(image: Buffer): { width: number; height: number } | null {
  let at = 2
  while (at + 9 <= image.length) {
    if (image[at] !== 0xff) return null
    const marker = image[at + 1]
    if (marker === 0xff) {
      at++
      continue
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: image.readUInt16BE(at + 5), width: image.readUInt16BE(at + 7) }
    }
    const length = image.readUInt16BE(at + 2)
    if (length < 2) return null
    at += 2 + length
  }
  return null
}

function webpSize(image: Buffer): { width: number; height: number } | null {
  if (image.length < 30) return null
  const kind = image.toString('latin1', 12, 16)
  if (kind === 'VP8X') return { width: 1 + image.readUIntLE(24, 3), height: 1 + image.readUIntLE(27, 3) }
  if (kind === 'VP8L' && image[20] === 0x2f) {
    const bits = image.readUInt32LE(21)
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) }
  }
  if (kind === 'VP8 ' && image.readUIntBE(23, 3) === 0x9d012a) {
    return { width: image.readUInt16LE(26) & 0x3fff, height: image.readUInt16LE(28) & 0x3fff }
  }
  return null
}

/** What the bytes say, whatever the file declared. Null for what is not an accepted image, or is too big. */
export function readImageInfo(image: Buffer): ImageInfo | null {
  if (image.length > MAX_IMAGE_BYTES) return null
  let extension: ImageExtension
  let size: { width: number; height: number } | null
  if (image.length > 3 && image.readUIntBE(0, 3) === 0xffd8ff) {
    extension = '.jpg'
    size = jpegSize(image)
  } else if (image.length >= 24 && image.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n' && image.toString('latin1', 12, 16) === 'IHDR') {
    extension = '.png'
    size = { width: image.readUInt32BE(16), height: image.readUInt32BE(20) }
  } else if (image.toString('latin1', 0, 4) === 'RIFF' && image.toString('latin1', 8, 12) === 'WEBP') {
    extension = '.webp'
    size = webpSize(image)
  } else return null
  if (!size || size.width === 0 || size.height === 0 || size.width * size.height > MAX_PIXELS) return null
  return { extension, ...size }
}
