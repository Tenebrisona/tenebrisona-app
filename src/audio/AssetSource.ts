import { AudioEngine } from './AudioEngine'
import { SpeedClock } from './SpeedClock'
import { speedOf } from './asset-chain'
import { recordedVoice } from './RecordedVoice'
import { Submix } from './Submix'
import { clipBuffer, MAX_DECODED_SECONDS } from './clip'
import { hasIntro, resolveLoop } from './loop-range'
import type { LoopRange } from './loop-range'
import { FileScan } from './peaks/FileScan'
import { playScan } from './peaks/play-scan'
import { metadataOf, streamAsset } from './stream'
import { loadSplicer, releaseMedia } from './stream-slots'
import { assetUrl } from '../shared/local-audio'
import { isTrimmed } from '../shared/trim'
import type { Asset, AssetType } from '../shared/types/investigation.types'

/**
 * Formats without an index of where each moment is. A media element guesses it from the bitrate: tens of
 * milliseconds away in a constant one, seconds or minutes in a variable one.
 */
const GUESSED_SEEK = /\.(mp3|aac)$/i

export { MAX_DECODED_SECONDS, releaseMedia }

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
  /** When to start, as a time of the AudioContext, for a decoded clip. Left out, now. */
  at?: number
  /** 1 is the speed of the file. Left out, it is the one that the pitch of the asset gives. */
  speed?: number
  /** When a sound that does not loop ends, as a time of the AudioContext. Called again when that moves. */
  onEndsAt?: (time: number) => void
  /**
   * Asked once, when the sound is ready to start: the time of the AudioContext of its first sample. `earliest`
   * is how many seconds this source needs. Undefined, or left out, it starts at once.
   */
  startAt?: (earliest: number) => number | undefined
}

/** Position in seconds of the original file. */
export interface ReadPosition {
  (): number
  /** What it plays of the file, also when the library does not know how long that is. The end may be infinite. */
  range: () => LoopRange
  /** Changes the speed while it plays. A stream cannot: it has to start again from where it is. */
  setSpeed?: (speed: number, seconds?: number) => void
}

export function isLooped(type: AssetType): boolean {
  return type === 'music' || type === 'ambience'
}

const shouldLoop = (asset: Asset, { once = false }: SourceOptions) => isLooped(asset.type) && !once

/** Where the table hears a sound of this type. A track of a playlist is music, also when its file is an ambience. */
export function busFor(type: AssetType, { isTrack = false } = {}): GainNode {
  if (type === 'voice') return recordedVoice
  return Submix.inputFor(isTrack && isLooped(type) ? 'music' : type)
}

/** For a preview, which is heard as the file is, whatever the Keeper lowered or muted for the table. */
export function previewBusFor(type: AssetType): GainNode {
  if (isLooped(type)) return AudioEngine.bus.ambientBus
  return type === 'voice' ? recordedVoice : AudioEngine.bus.sfxBus
}

/**
 * Starts an asset inside its cut points; music and ambience loop, unless `once`, and go back to the end of
 * their introduction. Without a cut or an introduction, they are streamed, unless the caller has them decoded. Otherwise the clip is decoded, unless the file is too long.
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
  /** Every pass plays the whole file. */
  const isWhole = !isTrimmed(asset) && !(loops && hasIntro(asset))
  const isGuessed = GUESSED_SEEK.test(asset.file_path ?? '') && (!isWhole || (options.from ?? 0) > 0)
  if (isLooped(asset.type) && isWhole && !options.buffer && !isGuessed) return stream()

  let buffer = options.buffer
  if (!buffer && isGuessed) {
    const read = await startScan(asset, destination, { ...options, loops })
    if (read) return read
    if (isLooped(asset.type) && isWhole) return stream()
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
  const range = resolveLoop(asset, buffer.duration, loops)
  const clip = clipBuffer(AudioEngine.ctx, buffer, range, loops ? 'loop' : 'oneshot')
  return playClip(asset, clip, range, destination, options)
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

export function playClip(
  asset: Asset,
  clip: AudioBuffer,
  range: LoopRange,
  destination: AudioNode,
  options: SourceOptions
): ReadPosition {
  const { start: clipStart, repeat } = range
  const { signal, from = clipStart, speed = speedOf(asset), onEnded, onEndsAt, startAt } = options
  const loops = shouldLoop(asset, options)
  const source = AudioEngine.createBufferSource(clip)
  source.loop = loops
  // In whole samples, as the clip was cut
  const loopStart = (Math.round(repeat * clip.sampleRate) - Math.round(clipStart * clip.sampleRate)) / clip.sampleRate
  if (loops && loopStart > 0) Object.assign(source, { loopStart, loopEnd: clip.duration })
  if (speed !== 1) source.playbackRate.value = speed
  source.connect(destination)
  source.onended = () => {
    source.disconnect()
    if (!signal.aborted) onEnded?.()
  }
  const offset = Math.min(Math.max(from - clipStart, 0), clip.duration)
  const at = options.at ?? startAt?.(0)
  const clock = new SpeedClock(offset, speed, Math.max(at ?? 0, AudioEngine.currentTime))
  const tellEnd = () => {
    if (!loops) onEndsAt?.(clock.timeOf(clip.duration))
  }
  source.start(at ?? 0, offset)
  tellEnd()
  signal.addEventListener('abort', () => source.stop(), { once: true })

  const read = () => {
    const position = clock.positionAt(AudioEngine.currentTime)
    if (position < clip.duration) return clipStart + position
    return clipStart + (loops ? loopStart + ((position - loopStart) % (clip.duration - loopStart)) : clip.duration)
  }
  return Object.assign(read, {
    range: () => range,
    setSpeed: (next: number, seconds?: number) => {
      clock.change(source.playbackRate, next, seconds)
      tellEnd()
    }
  })
}
