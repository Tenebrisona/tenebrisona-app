/**
 * Audio files made by the tests themselves, because the app ships without any
 * converter: MP3 and WAV written byte by byte, the rest from Chromium's encoders.
 */
import { closeSync, openSync, writeFileSync, writeSync } from 'node:fs'

/** Packs fields of any width, most significant bit first. */
function bits(fields) {
  const text = fields.map(([value, width]) => value.toString(2).padStart(width, '0')).join('')
  return Buffer.from(text.padEnd(Math.ceil(text.length / 8) * 8, '0').match(/.{8}/g).map((byte) => parseInt(byte, 2)))
}

const MP3_BITRATE_INDEX = { 32: 1, 64: 5, 128: 9, 192: 11 }
const MP3_RATE = 44100
export const MP3_FRAME_SECONDS = 1152 / MP3_RATE

/**
 * One mono MPEG-1 layer III frame: a few low frequency lines of value one, so
 * the global gain alone decides how loud it is.
 */
function mp3Frame(kbps, gain) {
  const quadruples = [[0b0111, 4], [0, 1], [0b0111, 4], [0, 1]]
  const granule = [[10, 12], [0, 9], [gain, 8], [0, 4], [0, 1], [0, 15], [0, 4], [0, 3], [0, 1], [0, 1], [1, 1]]
  const frame = Buffer.alloc(Math.floor((144 * kbps * 1000) / MP3_RATE))
  frame.set([0xff, 0xfb, MP3_BITRATE_INDEX[kbps] << 4, 0xc0])
  frame.set(bits([[0, 9], [0, 5], [0, 4], ...granule, ...granule]), 4)
  frame.set(bits([...quadruples, ...quadruples]), 21)
  return frame
}

export const LOUD = 200
export const QUIET = 170

/**
 * A variable bitrate MP3 without a Xing header, so no player knows its length:
 * it is guessed from the first bitrates, and seeking lands in the wrong place.
 * `gainAt(seconds)` gives the loudness.
 */
export function writeVbrMp3(path, { seconds, gainAt = () => LOUD, bitrateAt = (i) => (i < 100 ? 192 : i % 3 ? 32 : 64) }) {
  const count = Math.round(seconds / MP3_FRAME_SECONDS)
  const made = new Map()
  const file = openSync(path, 'w')
  let batch = []
  for (let i = 0; i < count; i++) {
    const kbps = bitrateAt(i)
    const gain = gainAt(i * MP3_FRAME_SECONDS)
    const key = kbps * 1000 + gain
    if (!made.has(key)) made.set(key, mp3Frame(kbps, gain))
    batch.push(made.get(key))
    if (batch.length === 4096 || i === count - 1) {
      writeSync(file, Buffer.concat(batch))
      batch = []
    }
  }
  closeSync(file)
  return count * MP3_FRAME_SECONDS
}

/** A 16-bit mono WAV whose sizes say `declared`, as an interrupted recorder leaves them. */
export function writeUnsizedWav(path, { seconds, declared, amplitudeAt = () => 0.5, sampleRate = 8000 }) {
  const frames = Math.round(seconds * sampleRate)
  const data = Buffer.alloc(44 + frames * 2)
  data.write('RIFF', 0)
  data.writeUInt32LE(declared, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(sampleRate, 24)
  data.writeUInt32LE(sampleRate * 2, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(declared, 40)
  for (let i = 0; i < frames; i++) {
    const value = Math.sin((2 * Math.PI * 220 * i) / sampleRate) * amplitudeAt(i / sampleRate)
    data.writeInt16LE(Math.round(value * 32767), 44 + i * 2)
  }
  writeFileSync(path, data)
}

/** Runs in the page: encodes a tone and returns the packets, as base64. */
async function encodeInPage(codec, seconds, extra) {
  const chunks = []
  let description
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      chunks.push(btoa(String.fromCharCode(...data)))
      const config = metadata?.decoderConfig?.description
      if (config) description = btoa(String.fromCharCode(...new Uint8Array(config.buffer ?? config)))
    },
    error: (error) => {
      throw error
    }
  })
  encoder.configure({ codec, sampleRate: 48000, numberOfChannels: 1, ...extra })
  for (let at = 0; at < seconds * 48000; at += 4800) {
    const samples = Float32Array.from({ length: 4800 }, (_, i) => Math.sin((2 * Math.PI * 440 * (at + i)) / 48000) * 0.5)
    encoder.encode(new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfChannels: 1, numberOfFrames: 4800, timestamp: (at / 48000) * 1e6, data: samples }))
  }
  await encoder.flush()
  return { chunks, description }
}

export async function encode(app, codec, seconds, extra = {}) {
  const { chunks, description } = await app.evaluate(encodeInPage, codec, seconds, extra)
  return { packets: chunks.map((chunk) => Buffer.from(chunk, 'base64')), description: description && Buffer.from(description, 'base64') }
}

/** Runs in the page: records a tone as a browser or a voice recorder does, without ever writing the duration. */
export async function record(app, path, mimeType, seconds) {
  const base64 = await app.evaluate(async (mimeType, seconds) => {
    const context = new AudioContext()
    const oscillator = context.createOscillator()
    const destination = context.createMediaStreamDestination()
    oscillator.connect(destination)
    const recorder = new MediaRecorder(destination.stream, { mimeType })
    const parts = []
    recorder.ondataavailable = ({ data }) => parts.push(data)
    oscillator.start()
    recorder.start(500)
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
    await new Promise((resolve) => {
      recorder.onstop = resolve
      recorder.stop()
    })
    await context.close()
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer())
    let text = ''
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
    return btoa(text)
  }, mimeType, seconds)
  writeFileSync(path, Buffer.from(base64, 'base64'))
}

/** An Ogg page per packet. Readers here do not check the checksum, and Chromium drops pages with a wrong one. */
function oggPage(packet, granule, sequence, flags = 0) {
  const lacing = [...Array(Math.floor(packet.length / 255)).fill(255), packet.length % 255]
  const head = Buffer.alloc(27)
  head.write('OggS', 0)
  head[5] = flags
  head.writeBigInt64LE(BigInt(granule), 6)
  head.writeUInt32LE(7, 14)
  head.writeUInt32LE(sequence, 18)
  head[26] = lacing.length
  const page = Buffer.concat([head, Buffer.from(lacing), packet])
  let crc = 0
  for (const byte of page) {
    crc ^= byte << 24
    for (let i = 0; i < 8; i++) crc = (crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1) >>> 0
  }
  page.writeUInt32LE(crc, 22)
  return page
}

/** Opus packets of 20 ms inside Ogg. */
export function writeOggOpus(path, { packets, description }) {
  const tags = Buffer.concat([Buffer.from('OpusTags'), Buffer.alloc(8)])
  const preSkip = description.readUInt16LE(10)
  writeFileSync(path, Buffer.concat([
    oggPage(description, 0, 0, 2),
    oggPage(tags, 0, 1),
    ...packets.map((packet, i) => oggPage(packet, preSkip + (i + 1) * 960, i + 2, i === packets.length - 1 ? 4 : 0))
  ]))
}

function crc(bytes, width, polynomial) {
  let value = 0
  for (const byte of bytes) {
    value ^= byte << (width - 8)
    for (let i = 0; i < 8; i++) value = (value & (1 << (width - 1)) ? (value << 1) ^ polynomial : value << 1) & ((1 << width) - 1)
  }
  return value
}

/** A mono 16-bit FLAC with uncompressed frames, whose header does not say how many samples it has. */
export function writeFlac(path, { seconds, sampleRate = 44_100 }) {
  const block = 4096
  const frames = Math.round((seconds * sampleRate) / block)
  const info = Buffer.alloc(34)
  info.writeUInt16BE(block, 0)
  info.writeUInt16BE(block, 2)
  // 20 bits of rate, 3 of channels, 5 of sample size and 36 of length, left at zero
  info.writeUInt32BE((sampleRate << 12) | (15 << 4), 10)
  const parts = [Buffer.from('fLaC'), Buffer.from([0x80, 0, 0, 34]), info]
  for (let n = 0; n < frames; n++) {
    const number = n < 128 ? [n] : [0xc0 | (n >> 6), 0x80 | (n & 63)]
    const header = [0xff, 0xf8, 0xc9, 0x08, ...number]
    const frame = Buffer.alloc(header.length + 2 + block * 2)
    frame.set([...header, crc(header, 8, 0x07), 0x02])
    for (let i = 0; i < block; i++) {
      frame.writeInt16BE(Math.round(Math.sin((2 * Math.PI * 440 * (n * block + i)) / sampleRate) * 16000), header.length + 2 + i * 2)
    }
    const end = Buffer.alloc(2)
    end.writeUInt16BE(crc(frame, 16, 0x8005))
    parts.push(frame, end)
  }
  writeFileSync(path, Buffer.concat(parts))
  return (frames * block) / sampleRate
}
