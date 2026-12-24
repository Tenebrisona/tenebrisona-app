import { AudioEngine } from './AudioEngine'
import { recordedVoice } from './RecordedVoice'
import { clipBuffer } from './clip'
import { FileScan } from './peaks/FileScan'
import { playScan } from './peaks/play-scan'
import { metadataOf, streamAsset } from './stream'
import { loadSplicer, releaseMedia } from './stream-slots'
import { assetUrl } from '../shared/local-audio'
import { isTrimmed, resolveTrim } from '../shared/trim'
import type { Asset, AssetType } from '../shared/types/investigation.types'

/** Longer files are streamed: decoded, they would take too much memory. */
export const MAX_DECODED_SECONDS = 600

/**
 * Formats without an index of where each moment is. A media element guesses it from the bitrate: tens of
 * milliseconds away in a constant one, seconds or minutes in a variable one.
 */
const GUESSED_SEEK = /\.(mp3|aac)$/i

export { releaseMedia }

// Ahead of the first loop, which would wait for it. That loop tries again and reports a failure.
loadSplicer().catch(() => {})

export interface SourceOptions {
  /** Aborting stops the sound and releases everything the source holds. */
  signal: AbortSignal
  /** The file became unreadable after it started. */
  onError: () => void
  /** Plays a music or an ambience only once. */
  once?: boolean
  /** The end of a sound that does not loop. */
  onEnded?: () => void
  /** The whole decoded file, when the caller already has it. */
  buffer?: AudioBuffer | null
  /** Where to start, in seconds of the original file. */
  from?: number
}

/** Position in seconds of the original file. */
export type ReadPosition = () => number

export function isLooped(type: AssetType): boolean {
  return type === 'music' || type === 'ambience'
}

const shouldLoop = (asset: Asset, { once = false }: SourceOptions) => isLooped(asset.type) && !once

export function busFor(type: AssetType): GainNode {
  if (isLooped(type)) return AudioEngine.bus.ambientBus
  return type === 'voice' ? recordedVoice : AudioEngine.bus.sfxBus
}

/**
 * Starts an asset inside its cut points; music and ambience loop, unless `once`.
 * Without a cut, they are streamed, unless the caller has them decoded. Otherwise the clip is decoded, unless the file is too long.
 * A long file is streamed by a media element, or read by us when the element would miss the cut.
 */
export async function startSource(
  asset: Asset,
  destination: AudioNode,
  options: SourceOptions
): Promise<ReadPosition> {
  const { signal } = options
  const loops = shouldLoop(asset, options)
  const stream = () => streamAsset(asset, destination, { ...options, loops })
  const isGuessed = GUESSED_SEEK.test(asset.file_path ?? '') && (isTrimmed(asset) || (options.from ?? 0) > 0)
  if (isLooped(asset.type) && !isTrimmed(asset) && !options.buffer && !isGuessed) return stream()

  let buffer = options.buffer
  if (!buffer && isGuessed) {
    const read = await startScan(asset, destination, { ...options, loops })
    if (read) return read
  }
  if (!buffer) {
    const element = await openMedia(asset.id, signal)
    const { duration } = element
    releaseMedia(element)
    // Also true for the infinite duration of files that do not declare one.
    if (!(duration <= MAX_DECODED_SECONDS)) return stream()
    buffer = await AudioEngine.decodeAsset(asset.id)
    signal.throwIfAborted()
  }
  const trim = resolveTrim(asset, buffer.duration)
  const clip = clipBuffer(AudioEngine.ctx, buffer, trim, shouldLoop(asset, options) ? 'loop' : 'oneshot')
  return playClip(asset, clip, trim.start, destination, options)
}

/** Null when the file is short enough to be decoded, or is one that only the browser may read. */
async function startScan(
  asset: Asset,
  destination: AudioNode,
  options: SourceOptions & { loops: boolean }
): Promise<ReadPosition | null> {
  const { signal } = options
  signal.throwIfAborted()
  const scan = new FileScan()
  const close = () => scan.close()
  signal.addEventListener('abort', close, { once: true })
  try {
    if ((await scan.open(asset.id)) > MAX_DECODED_SECONDS) return await playScan(scan, asset, destination, options)
  } catch (error) {
    signal.throwIfAborted()
    console.warn('[AssetSource]', error)
  }
  signal.removeEventListener('abort', close)
  close()
  return null
}

/** Resolves once the duration is known. The element is released on abort, or if the file cannot be read. */
export async function openMedia(id: number, signal: AbortSignal): Promise<HTMLAudioElement> {
  signal.throwIfAborted()
  const element = new Audio()
  element.crossOrigin = 'anonymous'
  element.preload = 'auto'
  element.src = assetUrl(id)
  signal.addEventListener('abort', () => releaseMedia(element), { once: true })
  try {
    await metadataOf(element, signal)
  } catch (error) {
    releaseMedia(element)
    throw error
  }
  return element
}

function playClip(
  asset: Asset,
  clip: AudioBuffer,
  clipStart: number,
  destination: AudioNode,
  options: SourceOptions
): ReadPosition {
  const { signal, from = clipStart, onEnded } = options
  const loops = shouldLoop(asset, options)
  const source = AudioEngine.createBufferSource(clip)
  source.loop = loops
  source.connect(destination)
  source.onended = () => {
    source.disconnect()
    if (!signal.aborted) onEnded?.()
  }
  const offset = Math.min(Math.max(from - clipStart, 0), clip.duration)
  const startedAt = AudioEngine.currentTime
  source.start(0, offset)
  signal.addEventListener('abort', () => source.stop(), { once: true })

  return () => {
    const elapsed = offset + AudioEngine.currentTime - startedAt
    return clipStart + (loops ? elapsed % clip.duration : Math.min(elapsed, clip.duration))
  }
}
