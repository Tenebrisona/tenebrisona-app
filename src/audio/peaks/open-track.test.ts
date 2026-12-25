/// <reference types="node" />
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LOUD, QUIET, writeFlac, writeOggOpus, writeUnsizedWav, writeVbrMp3 } from '../../../e2e/audio-files.mjs'
import { decodeSeekIndex, encodeSeekIndex } from '../../shared/seek-index'
import { decodeTrack } from './decode'
import { openTrack } from './open-track'
import { PeakBuckets } from './peak-buckets'
import { blockFrames } from './webm'
import type { ByteSource } from './reader'
import type { Track } from './track'

let dir: string
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'tenebrisona-peaks-'))
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function source(bytes: Uint8Array): ByteSource {
  return { size: bytes.length, read: async (start, end) => bytes.slice(start, end) }
}

const made = (name: string, write: (path: string) => void) => {
  const path = join(dir, name)
  write(path)
  return new Uint8Array(readFileSync(path))
}

async function times(track: Track, from: number, count = 3): Promise<number[]> {
  const result: number[] = []
  for await (const { time } of track.packets(from)) {
    result.push(time)
    if (result.length === count) break
  }
  return result
}

/** The first packet asked for must come a little before the point, never after. */
async function expectSeek(track: Track, from: number): Promise<void> {
  const [first] = await times(track, from)
  expect(first).toBeLessThanOrEqual(from)
  expect(first).toBeGreaterThan(from - 2)
}

const join_ = (...parts: (Uint8Array | number[])[]) => Buffer.concat(parts.map((part) => Buffer.from(part)))

describe('MP3 without a Xing header', () => {
  const gainAt = (time: number) => (time < 60 ? LOUD : QUIET)

  it('finds the duration of a variable bitrate file and seeks in it', async () => {
    const bytes = made('a.mp3', (path) => writeVbrMp3(path, { seconds: 120, gainAt }))
    const track = await openTrack(source(bytes))
    expect(track.duration).toBeCloseTo(120, 1)
    expect(track.codec).toMatchObject({ codec: 'mp3', numberOfChannels: 1, sampleRate: 44100 })
    await expectSeek(track, 90)
  })

  it('skips an ID3 tag and a damaged stretch, and drops a frame cut in half', async () => {
    const frames = made('b.mp3', (path) => writeVbrMp3(path, { seconds: 10 }))
    const tag = join_([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 7, 104], new Uint8Array(1000))
    const damaged = join_(tag, frames.subarray(0, 50_000), new Uint8Array(3000).fill(0xff), frames.subarray(50_000, -20))
    const { duration } = await openTrack(source(damaged))
    expect(duration).toBeGreaterThan(9.8)
    expect(duration).toBeLessThanOrEqual(10.03)
  })
})

describe('MP3 with the header of an encoder', () => {
  it('leaves out what the encoder added around the sound', async () => {
    const frames = made('g.mp3', (path) => writeVbrMp3(path, { seconds: 10, bitrateAt: () => 128 }))
    const size = Math.floor((144 * 128_000) / 44_100)
    const count = Math.floor(frames.length / size)
    const head = Buffer.alloc(size)
    head.set(frames.subarray(0, 4))
    // Mono: the tag comes after 17 bytes of side information. No Xing field is present
    head.write('Info', 21)
    head.write('LAME3.100', 29)
    // 576 samples before, 1000 after
    head.set([576 >> 4, ((576 & 15) << 4) | (1000 >> 8), 1000 & 255], 29 + 21)
    const track = await openTrack(source(join_(head, frames)))
    // The decoder adds 529 of its own
    expect(track.duration).toBeCloseTo((count * 1152 - 576 - 1000) / 44_100, 6)
    expect((await times(track, 0))[0]).toBeCloseTo(-(576 + 529) / 44_100, 6)
  })
})

it('gives a stretch of an MP3 that is a file by itself', async () => {
  const track = await openTrack(source(made('h.mp3', (path) => writeVbrMp3(path, { seconds: 120 }))))
  const { data, time } = await track.stretch!(30, 60)
  expect(time).toBeLessThanOrEqual(30 - 0.3)
  const part = await openTrack(source(data))
  expect(time + part.duration).toBeGreaterThanOrEqual(60)
  expect(time + part.duration).toBeLessThan(62)
  const last = await track.stretch!(90, 120)
  expect(last.time + (await openTrack(source(last.data))).duration).toBeCloseTo(track.duration, 6)
})

describe('a long MP3 that was already read once', () => {
  const HOURS = 3 * 3600
  const stamp = (bytes: Uint8Array) => ({ fileSize: bytes.length, mtimeMs: 1 })
  /** What the disk keeps between two sessions. */
  const kept = (bytes: Uint8Array, track: Track) => decodeSeekIndex(encodeSeekIndex(stamp(bytes), track.seekIndex!)!)!.index

  it('opens in less than 20 ms, reads little, and gives the same frames at the same times', async () => {
    const bytes = made('long.mp3', (path) => writeVbrMp3(path, { seconds: HOURS }))
    const first = await openTrack(source(bytes))
    const index = kept(bytes, first)
    let read = 0
    const counted: ByteSource = { size: bytes.length, read: async (start, end) => (read += end - start, bytes.subarray(start, end)) }

    const startedAt = performance.now()
    const track = await openTrack(counted, undefined, index)
    const [time] = await times(track, 9000, 1)
    expect(performance.now() - startedAt).toBeLessThan(20)
    expect(read).toBeLessThan(1024 * 1024)
    expect(time).toBeLessThanOrEqual(9000 - 0.3)
    expect(track.duration).toBe(first.duration)

    /** The frame that sounds at a moment, whatever the point where the reading began. */
    const frameAt = async (opened: Track, moment: number) => {
      for await (const { data, time } of opened.packets(moment)) if (time + 1152 / 44_100 > moment) return { data, time }
    }
    for (const moment of [0, 1, 599.9, 9000, HOURS - 1]) {
      const [a, b] = [await frameAt(first, moment), await frameAt(track, moment)]
      expect(b!.data).toEqual(a!.data)
      expect(Math.abs(b!.time - a!.time) * 44_100).toBeLessThan(0.001)
    }
  }, 30_000)

  it('is read again when the table does not say how to decode it', async () => {
    const bytes = made('short.mp3', (path) => writeVbrMp3(path, { seconds: 20 }))
    const index = { duration: 5, sampleRate: 44_100, startTime: 0, frameHeader: [0, 0, 0, 0, 0, 0, 0], points: [{ offset: 5, samples: 0 }] }
    expect((await openTrack(source(bytes), undefined, index)).duration).toBeCloseTo(20, 1)
  })
})

describe('WAV whose header does not say its size', () => {
  it.each([0, 0xffffffff])('reads to the end of the file when the size is %i', async (declared) => {
    const bytes = made('c.wav', (path) =>
      writeUnsizedWav(path, { seconds: 4, declared, amplitudeAt: (time) => (time < 2 ? 0.8 : 0.2) })
    )
    const track = await openTrack(source(bytes))
    expect(track.duration).toBe(4)
    const buckets = new PeakBuckets(track.duration, 4)
    await decodeTrack(track, 0, (time, planes, rate) => buckets.add(time, planes, rate))
    expect([...buckets.read()].map((peak) => Number(peak.toFixed(2)))).toEqual([1, 1, 0.25, 0.25])
    await expectSeek(track, 3)
  })
})

describe('other formats', () => {
  it('reads FLAC whose header does not count the samples', async () => {
    let seconds = 0
    const bytes = made('d.flac', (path) => {
      seconds = writeFlac(path, { seconds: 8 })
    })
    const track = await openTrack(source(bytes))
    expect(track.duration).toBeCloseTo(seconds, 3)
    await expectSeek(track, 5)
  })

  it('reads Opus in Ogg', async () => {
    const description = join_([...Buffer.from('OpusHead')], [1, 1, 0x38, 1, 0x80, 0xbb, 0, 0, 0, 0, 0])
    // Config 1 is a 20 ms SILK frame
    const packets = Array.from({ length: 500 }, () => Buffer.from([0x08, 1, 2, 3]))
    const bytes = made('e.ogg', (path) => writeOggOpus(path, { packets, description }))
    const track = await openTrack(source(bytes))
    expect(track.duration).toBeCloseTo(10, 1)
    expect(track.codec).toMatchObject({ codec: 'opus' })
    await expectSeek(track, 7)
  })

  it('reads AAC in ADTS', async () => {
    // AAC-LC, 48 kHz, stereo, 100 bytes a frame
    const frame = join_([0xff, 0xf1, 0x4c, 0x80, 100 >> 3, (100 & 7) << 5, 0xfc], new Uint8Array(93))
    const track = await openTrack(source(join_(...Array.from({ length: 469 }, () => frame))))
    expect(track.duration).toBeCloseTo((469 * 1024) / 48000, 3)
    expect(track.codec).toMatchObject({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2 })
    await expectSeek(track, 8)
  })

  const element = (id: number[], body: Uint8Array, unknownSize = false) =>
    join_(id, unknownSize ? [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff] : [0x10, body.length >> 16, body.length >> 8, body.length], body)

  it('reads a WebM recording, which declares neither duration nor the size of its clusters', async () => {
    const entry = element([0xae], join_(
      element([0xd7], join_([1])),
      element([0x83], join_([2])),
      element([0x86], Buffer.from('A_OPUS'))
    ))
    const clusters = Array.from({ length: 10 }, (_, second) =>
      element([0x1f, 0x43, 0xb6, 0x75], join_(
        element([0xe7], join_([(second * 1000) >> 8, (second * 1000) & 255])),
        ...Array.from({ length: 50 }, (_, i) => element([0xa3], join_([0x81, (i * 20) >> 8, (i * 20) & 255, 0x80, 0x08, 1, 2])))
      ), true)
    )
    const bytes = join_(
      element([0x1a, 0x45, 0xdf, 0xa3], new Uint8Array(0)),
      element([0x18, 0x53, 0x80, 0x67], join_(element([0x16, 0x54, 0xae, 0x6b], entry), ...clusters), true)
    )
    const track = await openTrack(source(bytes))
    expect(track.duration).toBeCloseTo(10, 2)
    await expectSeek(track, 6.5)
    // Cut off in the middle of a block
    expect((await openTrack(source(bytes.subarray(0, -3)))).duration).toBeCloseTo(9.98, 2)
  })

  it('splits the three kinds of WebM lacing', () => {
    const sizes = (block: number[], flags: number) => blockFrames(Uint8Array.from(block), 0, flags).map((frame) => frame.length)
    expect(sizes([2, 3, 2, ...Array(9).fill(0)], 0x02)).toEqual([3, 2, 4])
    expect(sizes([2, ...Array(9).fill(0)], 0x04)).toEqual([3, 3, 3])
    expect(sizes([2, 0x83, 0xbe, ...Array(9).fill(0)], 0x06)).toEqual([3, 2, 4])
  })

  const box = (type: string, ...parts: (Uint8Array | number[])[]) => {
    const body = join_(...parts)
    const head = Buffer.alloc(8)
    head.writeUInt32BE(body.length + 8)
    head.write(type, 4)
    return join_(head, body)
  }
  const u32 = (...values: number[]) => values.flatMap((v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255])

  function mp4(tables: Uint8Array[], extra: Uint8Array[] = []) {
    const esds = box('esds', u32(0), [3, 25, 0, 1, 0, 4, 17, 0x40, 0x15, 0, 0, 0, ...u32(0, 0), 5, 2, 0x11, 0x90])
    const sample = box('mp4a', [0, 0, 0, 0, 0, 0, 0, 1], u32(0, 0), [0, 2, 0, 16], u32(0, 48000 * 65536), esds)
    const trak = box('trak',
      box('tkhd', u32(0, 0, 0, 1)),
      box('mdia', box('mdhd', u32(0, 0, 0, 48000, 0)), box('hdlr', u32(0, 0), [...Buffer.from('soun')]),
        box('minf', box('stbl', box('stsd', u32(0, 1), sample), ...tables))))
    return box('moov', trak, ...extra)
  }

  it('reads the sample tables of an M4A', async () => {
    const count = 469
    const ftyp = box('ftyp', Buffer.from('M4A '), u32(0))
    const moov = (at: number) => mp4([
      box('stts', u32(0, 1, count, 1024)),
      box('stsc', u32(0, 1, 1, count, 1)),
      box('stsz', u32(0, 10, count)),
      box('stco', u32(0, 1, at))
    ])
    const at = ftyp.length + moov(0).length + 8
    const track = await openTrack(source(join_(ftyp, moov(at), box('mdat', new Uint8Array(count * 10)))))
    expect(track.duration).toBeCloseTo((count * 1024) / 48000, 3)
    expect(track.codec).toMatchObject({ codec: 'mp4a.40.2', numberOfChannels: 2, sampleRate: 48000 })
    await expectSeek(track, 8)
  })

  it('reads the fragments of a recorded MP4', async () => {
    const mvex = box('mvex', box('trex', u32(0, 1, 1, 1024, 10)))
    const fragment = () => {
      // Offsets are from the start of the moof, so its own size is needed
      const moof = (data: number) => box('moof', box('traf', box('tfhd', u32(0x020000, 1)), box('trun', u32(0x000001, 47, data))))
      return join_(moof(moof(0).length + 8), box('mdat', new Uint8Array(470)))
    }
    const bytes = join_(box('ftyp', Buffer.from('iso5'), u32(0)), mp4([], [mvex]), ...Array.from({ length: 10 }, fragment))
    const track = await openTrack(source(bytes))
    expect(track.duration).toBeCloseTo((470 * 1024) / 48000, 3)
    await expectSeek(track, 8)
  })

  it('rejects what has no audio', async () => {
    for (const bytes of [new Uint8Array(0), Buffer.from('this is not audio '.repeat(500)), join_(Buffer.from('RIFF\0\0\0\0WAVE'))]) {
      await expect(openTrack(source(bytes))).rejects.toThrow()
    }
  })
})
