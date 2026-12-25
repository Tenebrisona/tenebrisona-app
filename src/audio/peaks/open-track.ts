import type { SeekIndex } from '../../shared/seek-index'
import { openFlac } from './flac'
import { openMp4 } from './mp4'
import { openFrames, adtsHeader, mp3Header } from './mpeg'
import { openOgg } from './ogg'
import { ascii, Reader, type ByteSource } from './reader'
import { id3Length, type Track } from './track'
import { openWav } from './wav'
import { openWebm } from './webm'

/**
 * Finds the format by the contents, because an extension can lie, and reads the track. With `known`, from an earlier
 * reading of this same file, an MP3 or an AAC opens without being read whole.
 */
export async function openTrack(source: ByteSource, onProgress: (read: number) => void = () => {}, known?: SeekIndex | null): Promise<Track> {
  const reader = new Reader(source)
  const report = () => onProgress(reader.reached / Math.max(1, reader.size))
  if (known && adtsHeader(new Uint8Array(known.frameHeader))) return openFrames(reader, 'adts', report, known)
  if (known && mp3Header(new Uint8Array(known.frameHeader))) return openFrames(reader, 'mp3', report, known)
  const head = await reader.bytes(await id3Length(reader), 12)
  if (ascii(head) === 'RIFF' && ascii(head, 8) === 'WAVE') return openWav(reader)
  if (ascii(head) === 'OggS') return openOgg(reader, report)
  if (ascii(head) === 'fLaC') return openFlac(reader, report)
  if (ascii(head, 4) === 'ftyp') return openMp4(reader, report)
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return openWebm(reader, report)
  return openFrames(reader, adtsHeader(head) ? 'adts' : 'mp3', report, known)
}
