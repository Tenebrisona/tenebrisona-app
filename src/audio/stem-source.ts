import { AudioEngine } from './AudioEngine'
import { openMedia, playClip, releaseMedia } from './AssetSource'
import type { ReadPosition } from './AssetSource'
import { inStep, phaseOf } from './StemClock'
import type { GroupStart, StemSeat } from './StemClock'
import { clipBuffer, MAX_DECODED_SECONDS } from './clip'
import { resolveLoop } from './loop-range'
import type { LoopRange } from './loop-range'
import { FileScan } from './peaks/FileScan'
import { playScan } from './peaks/play-scan'
import { streamAsset } from './stream'
import type { Asset } from '../shared/types/investigation.types'

interface StemOptions {
  /** Aborting stops the sound and releases everything it holds. */
  signal: AbortSignal
  /** The file became unreadable after it started. */
  onError: () => void
  speed: number
  seat: StemSeat
}

/** To schedule a decoded stem that is late, and to read the first piece of one that is not decoded. */
const SCHEDULE_AHEAD = 0.02
const READ_AHEAD = 0.5

/** When it is first heard, on the clock of the AudioContext. */
export type StemPosition = ReadPosition & { startsAt: number }

/**
 * Starts one layer of a music on the exact sample where the clock of its group says. A media element cannot
 * do it, so the file is decoded or, when the group is too long for the memory, read by us piece by piece.
 */
export async function startStem(asset: Asset, destination: AudioNode, options: StemOptions): Promise<StemPosition> {
  const { signal, seat } = options
  const element = await openMedia(asset.id, signal)
  const declared = resolveLoop(asset, element.duration, true)
  releaseMedia(element)
  const isDecoded = await seat.measure(declared.end - declared.start)
  signal.throwIfAborted()
  if (!isDecoded) {
    const read = await readStem(asset, destination, options)
    if (read) return read
    // A file that only the browser reads. An infinite length is one that it does not declare.
    if (!(declared.end <= MAX_DECODED_SECONDS)) return streamStem(asset, destination, options, declared)
  }

  const buffer = await AudioEngine.decodeAsset(asset.id)
  signal.throwIfAborted()
  const whole = resolveLoop(asset, buffer.duration, true)
  const start = await seat.begin(whole.end - whole.start)
  signal.throwIfAborted()
  const range = inStep(whole, start)
  const clip = clipBuffer(AudioEngine.ctx, buffer, range, 'loop')
  const { startsAt, from } = placeOf(start, range, options.speed, SCHEDULE_AHEAD)
  return Object.assign(playClip(asset, clip, range, destination, { ...options, from, at: startsAt }), { startsAt })
}

/** Where the stem is at the first moment when it can be heard. */
function placeOf({ at }: GroupStart, range: LoopRange, speed: number, ahead: number): { startsAt: number; from: number } {
  const startsAt = Math.max(at, AudioEngine.currentTime + ahead)
  return { startsAt, from: phaseOf((startsAt - at) * speed, range) }
}

/** Null when the file cannot be read this way. */
async function readStem(asset: Asset, destination: AudioNode, options: StemOptions): Promise<StemPosition | null> {
  const { signal, seat, speed } = options
  let scan: FileScan | undefined
  try {
    const opened = (scan = new FileScan())
    signal.addEventListener('abort', () => opened.close(), { once: true })
    await scan.open(asset.id)
  } catch (error) {
    scan?.close()
    signal.throwIfAborted()
    console.warn('[stem-source]', error)
    return null
  }
  const whole = resolveLoop(asset, scan.duration, true)
  const start = await seat.begin(whole.end - whole.start)
  signal.throwIfAborted()
  const range = inStep(whole, start)
  const { startsAt, from } = placeOf(start, range, speed, READ_AHEAD)
  const read = await playScan(scan, { ...asset, end_ms: range.end * 1000 }, destination, { ...options, loops: true, from, at: startsAt })
  return Object.assign(read, { startsAt })
}

/** As near as a media element gets: some milliseconds from the others. */
async function streamStem(asset: Asset, destination: AudioNode, options: StemOptions, range: LoopRange): Promise<StemPosition> {
  const start = await options.seat.begin(range.end - range.start)
  options.signal.throwIfAborted()
  // It starts as soon as it is asked to
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, start.at - AudioEngine.currentTime) * 1000))
  options.signal.throwIfAborted()
  const { from } = placeOf(start, range, options.speed, 0)
  const read = await streamAsset(asset, destination, { ...options, loops: true, from: Number.isFinite(from) ? from : undefined })
  return Object.assign(read, { startsAt: AudioEngine.currentTime })
}
