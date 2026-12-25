import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { bufferSource } from './audio-container.js'
import { extractCover, readEmbeddedCover } from './embedded-cover.js'
import { MAX_IMAGE_BYTES, readImageInfo } from './cover-image.js'

const u32 = (value: number) => {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(value)
  return bytes
}
const u32le = (value: number) => u32(value).reverse()
const u24 = (value: number) => u32(value).subarray(1)
const syncsafe = (value: number) => Buffer.from([(value >> 21) & 127, (value >> 14) & 127, (value >> 7) & 127, value & 127])
const latin = (text: string) => Buffer.from(text, 'latin1')
const bytes = (...parts: (Buffer | string | number[])[]) =>
  Buffer.concat(parts.map((part) => (typeof part === 'string' ? latin(part) : Buffer.from(part))))

/** Only the start of a PNG, which is all that the app reads by itself. `tail` tells one from another. */
const png = (tail: number[] = [1], width = 10, height = 10) =>
  bytes('\x89PNG\r\n\x1a\n', u32(13), 'IHDR', u32(width), u32(height), [8, 6, 0, 0, 0], tail)
const jpeg = (width: number, height: number) =>
  bytes([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xff, 0xc2, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 1, 0])
const front = png([1])
const back = png([2])

const extract = (file: Buffer) => extractCover(bufferSource(file))

describe('ID3', () => {
  const sizes = { 2: u24, 3: u32, 4: syncsafe }
  const frame = (version: 2 | 3 | 4, id: string, body: Buffer, flags = [0, 0]) =>
    bytes(id, sizes[version](body.length), version === 2 ? [] : flags, body)
  const apic = (image: Buffer, type = 3, mime = 'image/png\0', head: Buffer = bytes([0], mime, [type], 'capa\0')) => bytes(head, image)
  const tag = (version: number, flags: number, ...frames: Buffer[]) => {
    const body = Buffer.concat(frames)
    return bytes('ID3', [version, 0, flags], syncsafe(body.length), body, 'the sound itself')
  }
  /** Puts a zero after each 0xFF, as a program that writes the tag does. */
  const unsync = (bytes: Buffer) => Buffer.from([...bytes].flatMap((byte) => (byte === 0xff ? [0xff, 0] : [byte])))
  const withMarks = png([0xff, 0xe0, 0xff, 0, 0xff])

  it.each([3, 4] as const)('prefers the front cover in version 2.%i', async (version) => {
    const file = tag(version, 0, frame(version, 'TIT2', latin('\0Chuva')), frame(version, 'APIC', apic(back, 4)), frame(version, 'APIC', apic(front)))
    expect(await extract(file)).toEqual(front)
    expect(await extract(tag(version, 0, frame(version, 'APIC', apic(back, 4))))).toEqual(back)
  })

  it('reads version 2.2', async () => {
    const pic = (image: Buffer, type: number) => bytes([0], 'PNG', [type], 'capa\0', image)
    expect(await extract(tag(2, 0, frame(2, 'PIC', pic(back, 4)), frame(2, 'PIC', pic(front, 3))))).toEqual(front)
    expect(await extract(tag(2, 0x80, unsync(frame(2, 'PIC', pic(withMarks, 3)))))).toEqual(withMarks)
  })

  it('finds the image after a description in UTF-16', async () => {
    const head = bytes([1], 'image/png\0', [3], [0xff, 0xfe, 0x41, 0, 0, 1, 0, 0])
    expect(await extract(tag(3, 0, frame(3, 'APIC', bytes(head, front))))).toEqual(front)
  })

  it('undoes the unsynchronisation of the whole tag and of one frame', async () => {
    expect(await extract(tag(3, 0x80, unsync(frame(3, 'APIC', apic(withMarks)))))).toEqual(withMarks)
    const body = unsync(apic(withMarks))
    expect(await extract(tag(4, 0, frame(4, 'APIC', bytes(syncsafe(body.length), body), [0, 0x03])))).toEqual(withMarks)
    expect(await extract(tag(4, 0x80, frame(4, 'APIC', body)))).toEqual(withMarks)
  })

  it('goes over an extended header, and leaves encrypted frames alone', async () => {
    expect(await extract(tag(3, 0x40, u32(6), Buffer.alloc(6), frame(3, 'APIC', apic(front))))).toEqual(front)
    expect(await extract(tag(4, 0x40, syncsafe(6), Buffer.alloc(2), frame(4, 'APIC', apic(front))))).toEqual(front)
    expect(await extract(tag(3, 0, frame(3, 'APIC', apic(back), [0, 0x40]), frame(3, 'APIC', apic(front, 0))))).toEqual(front)
  })

  it('believes the bytes, and not the declared type', async () => {
    expect(await extract(tag(3, 0, frame(3, 'APIC', apic(front, 3, 'image/svg+xml\0'))))).toEqual(front)
    for (const fake of [latin('<svg onload="x()"></svg>'), latin('GIF89a'), latin('http://example.org/a.png')]) {
      expect(await extract(tag(3, 0, frame(3, 'APIC', apic(fake))))).toBeNull()
    }
  })

  it('keeps what it found before the damage', async () => {
    const lying = bytes('APIC', u32(0x7fffffff), [0, 0], apic(front))
    expect(await extract(tag(3, 0, frame(3, 'APIC', apic(back, 4)), lying))).toEqual(back)
    expect(await extract(tag(3, 0, lying))).toBeNull()
  })

  it('finds a FLAC after the tag', async () => {
    const body = tag(3, 0, frame(3, 'TIT2', latin('\0Chuva'))).subarray(0, -'the sound itself'.length)
    expect(await extract(bytes(body, flac(picture(front))))).toEqual(front)
  })
})

const picture = (image: Buffer, type = 3, declared = image.length) =>
  bytes(u32(type), u32(9), 'image/png', u32(2), 'oi', Buffer.alloc(16), u32(declared), image)
function flac(...pictures: Buffer[]): Buffer {
  const blocks = [Buffer.alloc(34), ...pictures].map((body, i) => bytes([(i === 0 ? 0 : 6) | (i === pictures.length ? 0x80 : 0)], u24(body.length), body))
  return bytes('fLaC', ...blocks, 'the sound itself')
}

describe('FLAC', () => {
  it('prefers the front cover', async () => {
    expect(await extract(flac(picture(back, 4), picture(front)))).toEqual(front)
    expect(await extract(flac(picture(back, 4)))).toEqual(back)
    expect(await extract(flac())).toBeNull()
  })

  it('refuses an image that says to be larger than its block', async () => {
    expect(await extract(flac(picture(front, 3, 0xffffffff)))).toBeNull()
    expect(await extract(flac(picture(back, 4), picture(front, 3, front.length + 1)))).toEqual(back)
  })
})

describe('MP4', () => {
  const box = (type: string, ...content: Buffer[]) => bytes(u32(8 + Buffer.concat(content).length), type, ...content)
  const covr = (...images: Buffer[]) => box('covr', ...images.map((image) => box('data', u32(14), u32(0), image)))
  const moov = (content: Buffer, version = Buffer.alloc(4)) =>
    box('moov', box('mvhd', Buffer.alloc(100)), box('udta', box('meta', version, box('hdlr', Buffer.alloc(25)), box('ilst', box('©nam', Buffer.alloc(9)), content))))
  const ftyp = box('ftyp', latin('M4A \0\0\0\0'))
  const mdat = box('mdat', Buffer.alloc(5000, 7))

  it('finds the cover with the index at the start or at the end', async () => {
    expect(await extract(bytes(ftyp, moov(covr(front, back)), mdat))).toEqual(front)
    expect(await extract(bytes(ftyp, mdat, moov(covr(front))))).toEqual(front)
    const long = bytes(u32(1), 'mdat', u32(0), u32(16 + 300), Buffer.alloc(300))
    expect(await extract(bytes(ftyp, long, moov(covr(front))))).toEqual(front)
  })

  it('reads the variant of QuickTime', async () => {
    expect(await extract(bytes(ftyp, moov(covr(front), Buffer.alloc(0))))).toEqual(front)
  })

  it('ends with boxes that do not fit, have no size or go in circles', async () => {
    for (const bad of [bytes(u32(4), 'moov'), bytes(u32(0x7fffffff), 'moov'), bytes(u32(1), 'moov', u32(0xffffffff), u32(0xffffffff)), bytes(u32(1), 'moov', u32(0), u32(0))]) {
      expect(await extract(bytes(ftyp, bad, moov(covr(front))))).toBeNull()
    }
    let deep = covr(front)
    for (let i = 0; i < 5000; i++) deep = box('moov', deep)
    expect(await extract(bytes(ftyp, deep))).toBeNull()
  })
})

describe('Ogg', () => {
  const page = (serial: number, lacing: number[], body: Buffer) =>
    bytes('OggS', Buffer.alloc(10), u32le(serial), Buffer.alloc(8), [lacing.length], lacing, body)
  /** Splits a packet in pages with `segments` of 255 bytes at most. */
  function pages(serial: number, packet: Buffer, segments: number): Buffer {
    const lacing = [...Array<number>(Math.floor(packet.length / 255)).fill(255), packet.length % 255]
    const result: Buffer[] = []
    for (let i = 0; i < lacing.length; i += segments) {
      result.push(page(serial, lacing.slice(i, i + segments), packet.subarray(i * 255, (i + segments) * 255)))
    }
    return Buffer.concat(result)
  }
  const comments = (start: string, list: Buffer[], count = list.length) =>
    bytes(start, u32le(3), 'app', u32le(count), ...list.flatMap((text) => [u32le(text.length), text]))
  const cover = (image: Buffer, type = 3) => latin(`metadata_block_picture=${picture(image, type).toString('base64')}`)
  const big = png(Array.from({ length: 3000 }, (_, i) => i % 256))
  const opus = page(7, [19], bytes('OpusHead', Buffer.alloc(11)))
  const vorbis = page(7, [30], bytes('\x01vorbis', Buffer.alloc(23)))

  it.each([['OpusTags', opus], ['\x03vorbis', vorbis]])('joins the comments of %j that go over many pages', async (start, first) => {
    const packet = comments(start, [latin('TITLE=Chuva'), cover(back, 4), cover(big)])
    expect(await extract(bytes(first, pages(7, packet, 3)))).toEqual(big)
  })

  it('leaves the pages of another stream out', async () => {
    const packet = comments('OpusTags', [cover(big)])
    const half = pages(7, packet, 5)
    const cut = 27 + 5 + 5 * 255
    const other = page(9, [200], Buffer.alloc(200, 1))
    expect(await extract(bytes(page(9, [20], latin('fishead\0'.padEnd(20))), opus, half.subarray(0, cut), other, half.subarray(cut)))).toEqual(big)
  })

  it('ends with counts and sizes that are not true', async () => {
    const image = cover(front)
    expect(await extract(bytes(opus, pages(7, comments('OpusTags', [image], 0xffffffff), 255)))).toEqual(front)
    expect(await extract(bytes(opus, pages(7, bytes('OpusTags', u32le(0xfffffff0), 'x'), 255)))).toBeNull()
    expect(await extract(bytes(opus, pages(7, comments('OpusTags', [cover(big)]), 3).subarray(0, 900)))).toBeNull()
    expect(await extract(bytes(opus, ...Array<Buffer>(3000).fill(page(7, [], Buffer.alloc(0)))))).toBeNull()
  })
})

it('never reads much, whatever the file says', async () => {
  const size = 2 ** 40
  // Every block of this endless FLAC is an empty one
  const read = vi.fn(async (at: number, length: number) => (at === 0 ? latin('fLaC'.padEnd(length, '\0')) : Buffer.alloc(length)))
  expect(await extractCover({ size, read })).toBeNull()
  expect(read.mock.calls.length).toBeLessThanOrEqual(10_000)
  expect(read.mock.calls.reduce((sum, [, length]) => sum + length, 0)).toBeLessThan(33 * 1024 * 1024)
})

it('survives a cut or a wrong byte anywhere', async () => {
  const tag = bytes('ID3', [4, 0, 0], syncsafe(200), 'APIC', syncsafe(front.length + 13), [0, 0, 0], 'image/png\0', [3, 0], front)
  for (const file of [flac(picture(back, 4), picture(front)), tag]) {
    for (let i = 0; i < file.length; i++) {
      await extract(file.subarray(0, i))
      for (const value of [0, 0x7f, 0xff]) {
        const broken = Buffer.from(file)
        broken[i] = value
        const found = await extract(broken)
        if (found) expect(readImageInfo(found)).not.toBeNull()
      }
    }
  }
})

it('reads a file of the disk without changing it, and rejects when there is none', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tenebrisona-cover-'))
  try {
    const path = join(dir, 'chuva.mp3')
    // The extension is wrong on purpose
    writeFileSync(path, flac(picture(front)))
    const before = readFileSync(path)
    expect(await readEmbeddedCover(path)).toEqual(front)
    expect(readFileSync(path)).toEqual(before)
    await expect(readEmbeddedCover(join(dir, 'none.mp3'))).rejects.toThrow('ENOENT')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('readImageInfo', () => {
  const webp = (kind: string, body: number[]) => bytes('RIFF', u32le(40), 'WEBP', kind, u32le(10), body, Buffer.alloc(20))

  it('reads the size of each format', () => {
    expect(readImageInfo(jpeg(640, 480))).toEqual({ extension: '.jpg', width: 640, height: 480 })
    expect(readImageInfo(png([], 300, 200))).toEqual({ extension: '.png', width: 300, height: 200 })
    expect(readImageInfo(webp('VP8X', [0, 0, 0, 0, 0x2b, 1, 0, 0xc7, 0, 0]))).toEqual({ extension: '.webp', width: 300, height: 200 })
    expect(readImageInfo(webp('VP8 ', [0, 0, 0, 0x9d, 1, 0x2a, 0x2c, 1, 0xc8, 0]))).toEqual({ extension: '.webp', width: 300, height: 200 })
    expect(readImageInfo(webp('VP8L', [0x2f, 0x2b, 0xc1, 0x31, 0]))).toEqual({ extension: '.webp', width: 300, height: 200 })
  })

  it('refuses what is too big, empty or cut short', () => {
    expect(readImageInfo(png([], 60_000, 60_000))).toBeNull()
    expect(readImageInfo(png([], 0, 10))).toBeNull()
    expect(readImageInfo(jpeg(640, 480).subarray(0, 12))).toBeNull()
    expect(readImageInfo(Buffer.concat([png(), Buffer.alloc(MAX_IMAGE_BYTES)]))).toBeNull()
    expect(readImageInfo(Buffer.alloc(0))).toBeNull()
  })
})
