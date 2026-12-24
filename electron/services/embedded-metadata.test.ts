import { describe, expect, it } from 'vitest'
import { bufferSource } from './audio-container.js'
import { extractMetadata, NO_METADATA } from './embedded-metadata.js'

const u32 = (value: number) => {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(value)
  return bytes
}
const u32le = (value: number) => u32(value).reverse()
const u24 = (value: number) => u32(value).subarray(1)
const syncsafe = (value: number) => Buffer.from([(value >> 21) & 127, (value >> 14) & 127, (value >> 7) & 127, value & 127])
const bytes = (...parts: (Buffer | string | number[])[]) =>
  Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part))))
const utf16le = (text: string) => Buffer.from(text, 'utf16le')
const utf16be = (text: string) => Buffer.from(utf16le(text)).swap16()

const extract = (file: Buffer) => extractMetadata(bufferSource(file))

describe('ID3', () => {
  const sizes = { 2: u24, 3: u32, 4: syncsafe }
  const frame = (version: 2 | 3 | 4, id: string, body: Buffer, flags = [0, 0]) => bytes(id, sizes[version](body.length), version === 2 ? [] : flags, body)
  const tag = (version: number, flags: number, ...frames: Buffer[]) => {
    const body = Buffer.concat(frames)
    return bytes('ID3', [version, 0, flags], syncsafe(body.length), body, 'the sound itself')
  }
  const latin = (text: string) => bytes([0], text)
  const unsync = (data: Buffer) => Buffer.from([...data].flatMap((byte) => (byte === 0xff ? [0xff, 0] : [byte])))
  const titleOf = async (body: Buffer) => (await extract(tag(3, 0, frame(3, 'TIT2', body)))).title

  it.each([3, 4] as const)('reads version 2.%i', async (version) => {
    const file = tag(version, 0, frame(version, 'APIC', bytes([0], 'x')), frame(version, 'TIT2', latin('Órgão\0')), frame(version, 'TPE1', latin('Ana')),
      frame(version, 'TALB', latin('Noite')), frame(version, 'TBPM', latin('120')), frame(version, 'TKEY', latin('F#m')))
    expect(await extract(file)).toEqual({ title: 'Órgão', artist: 'Ana', album: 'Noite', bpm: 120, key: 'F#m' })
  })

  it('reads version 2.2', async () => {
    const file = tag(2, 0, frame(2, 'TT2', latin('Chuva')), frame(2, 'TP1', latin('Ana')), frame(2, 'TAL', latin('Noite')), frame(2, 'TBP', latin('90')), frame(2, 'TKE', latin('8A')))
    expect(await extract(file)).toEqual({ title: 'Chuva', artist: 'Ana', album: 'Noite', bpm: 90, key: 'Am' })
  })

  it('reads every way to write a text', async () => {
    const text = 'Órgão 夜'
    expect(await titleOf(bytes([1, 0xff, 0xfe], utf16le(text), [0, 0]))).toBe(text)
    expect(await titleOf(bytes([1, 0xfe, 0xff], utf16be(text)))).toBe(text)
    expect(await titleOf(bytes([1], utf16le(text)))).toBe(text)
    expect(await titleOf(bytes([2], utf16be(text)))).toBe(text)
    expect(await titleOf(bytes([3], Buffer.from(text)))).toBe(text)
    // Half of a character at the end
    expect(await titleOf(bytes([1, 0xff, 0xfe], utf16le('Chuva'), [0x41]))).toBe('Chuva')
  })

  it('undoes the unsynchronisation', async () => {
    const body = bytes([1, 0xff, 0xfe], utf16le('Chuva ÿ'))
    expect((await extract(tag(3, 0x80, unsync(frame(3, 'TIT2', body))))).title).toBe('Chuva ÿ')
    const written = unsync(body)
    expect((await extract(tag(4, 0, frame(4, 'TIT2', bytes(syncsafe(body.length), written), [0, 0x03])))).title).toBe('Chuva ÿ')
  })

  it('takes the first of many values, on one line, and never a long one', async () => {
    expect(await titleOf(latin('  Um\r\n título\x07 \0Outro'))).toBe('Um título')
    expect(await titleOf(latin(' \0 '))).toBeNull()
    expect(await titleOf(latin('a'.repeat(5000)))).toHaveLength(200)
    expect(await titleOf(latin('a'.repeat(9000)))).toBeNull()
    expect((await extract(tag(3, 0, frame(3, 'TIT2', latin('A')), frame(3, 'TIT2', latin('B'))))).title).toBe('A')
  })

  it.each([['0', null], ['19', null], ['301', null], ['fast', null], ['', null], ['92,5', 92.5], ['128.004', 128], ['20', 20], ['300', 300]])(
    'reads a tempo of "%s" as %s', async (text, bpm) => {
      expect((await extract(tag(3, 0, frame(3, 'TBPM', latin(text))))).bpm).toBe(bpm)
    })

  it('keeps what it found before the damage', async () => {
    const lying = bytes('TPE1', u32(0x7fffffff), [0, 0], 'x')
    expect(await extract(tag(3, 0, frame(3, 'TIT2', latin('Chuva')), lying))).toEqual({ ...NO_METADATA, title: 'Chuva' })
  })
})

const comments = (list: string[], count = list.length) =>
  bytes(u32le(3), 'app', u32le(count), ...list.flatMap((text) => [u32le(Buffer.byteLength(text)), Buffer.from(text)]))
const LIST = ['title=Órgão', 'Artist=Ana', 'ALBUM=Noite', 'bpm=75', 'INITIALKEY=Eb', 'COMMENT=x', 'broken']
const EXPECTED = { title: 'Órgão', artist: 'Ana', album: 'Noite', bpm: 75, key: 'Eb' }
const flac = (body: Buffer) => bytes('fLaC', [0], u24(34), Buffer.alloc(34), [0x84], u24(body.length), body, 'sound')

it('reads FLAC, alone or after an ID3 tag', async () => {
  expect(await extract(flac(comments(LIST)))).toEqual(EXPECTED)
  const title = bytes('TIT2', u32(6), [0, 0, 0], 'Chuva')
  expect(await extract(bytes('ID3', [3, 0, 0], syncsafe(title.length), title, flac(comments(LIST))))).toEqual({ ...EXPECTED, title: 'Chuva' })
  expect(await extract(flac(comments(LIST, 0xffffffff)))).toEqual(EXPECTED)
})

it.each([['OpusTags', bytes('OpusHead', Buffer.alloc(11))], ['\x03vorbis', bytes('\x01vorbis', Buffer.alloc(23))]])('reads Ogg with %j', async (start, head) => {
  const page = (packet: Buffer) => bytes('OggS', Buffer.alloc(10), u32le(7), Buffer.alloc(8), [1 + Math.floor(packet.length / 255)],
    [...Array<number>(Math.floor(packet.length / 255)).fill(255), packet.length % 255], packet)
  expect(await extract(bytes(page(head), page(bytes(start, comments(LIST)))))).toEqual(EXPECTED)
})

it('reads MP4', async () => {
  const box = (type: string, ...content: Buffer[]) => bytes(u32(8 + Buffer.concat(content).length), type, ...content)
  const item = (type: string, value: Buffer, kind = 1) => box(type, box('data', u32(kind), u32(0), value))
  const file = (...items: Buffer[]) => bytes(box('ftyp', bytes('M4A \0\0\0\0')), box('mdat', Buffer.alloc(50)),
    box('moov', box('udta', box('meta', Buffer.alloc(4), box('hdlr', Buffer.alloc(25)), box('ilst', ...items)))))
  expect(await extract(file(item('\xa9nam', Buffer.from('Órgão')), item('\xa9ART', Buffer.from('Ana')), item('\xa9alb', Buffer.from('Noite')), item('tmpo', Buffer.from([0, 75]), 21))))
    .toEqual({ ...EXPECTED, key: null })
  expect(await extract(file(item('tmpo', Buffer.from([0, 0]), 21)))).toEqual(NO_METADATA)
})

it('says nothing about what it does not know, and survives a cut or a wrong byte anywhere', async () => {
  for (const other of ['', 'RIFF', 'x'.repeat(100)]) expect(await extract(bytes(other))).toEqual(NO_METADATA)
  const file = flac(comments(LIST))
  for (let i = 0; i < file.length; i++) {
    await extract(file.subarray(0, i))
    for (const value of [0, 0x7f, 0xff]) {
      const broken = Buffer.from(file)
      broken[i] = value
      await extract(broken)
    }
  }
})
