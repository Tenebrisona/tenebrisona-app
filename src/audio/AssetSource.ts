import { AudioEngine } from './AudioEngine'
import { recordedVoice } from './RecordedVoice'
import { clipBuffer } from './clip'
import { rampTo } from './ramp'
import { assetUrl } from '../shared/local-audio'
import { isTrimmed, resolveTrim } from '../shared/trim'
import type { Asset, AssetType } from '../shared/types/investigation.types'

/** Longer files are streamed: decoded, they would take too much memory. */
export const MAX_DECODED_SECONDS = 600

const SEAM_FADE = 0.03
const WATCH_INTERVAL_MS = 250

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
 * Without a cut, they are streamed. Otherwise the clip is decoded, unless the file is too long.
 */
export async function startSource(
  asset: Asset,
  destination: AudioNode,
  options: SourceOptions
): Promise<ReadPosition> {
  const { signal } = options
  if (isLooped(asset.type) && !isTrimmed(asset)) return streamWhole(asset, destination, options)

  let buffer = options.buffer
  if (!buffer) {
    const element = await openMedia(asset.id, signal)
    // Also true for the infinite duration of files that do not declare one.
    if (!(element.duration <= MAX_DECODED_SECONDS)) return streamClip(asset, element, destination, options)
    releaseMedia(element)
    buffer = await AudioEngine.decodeAsset(asset.id)
    signal.throwIfAborted()
  }
  const trim = resolveTrim(asset, buffer.duration)
  const clip = clipBuffer(AudioEngine.ctx, buffer, trim, shouldLoop(asset, options) ? 'loop' : 'oneshot')
  return playClip(asset, clip, trim.start, destination, options)
}

/** Resolves once the duration is known. The element is released on abort. */
export function openMedia(id: number, signal: AbortSignal): Promise<HTMLAudioElement> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const element = createMedia(id, signal)
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    element.addEventListener('loadedmetadata', () => resolve(element), { once: true })
    element.addEventListener(
      'error',
      () => {
        releaseMedia(element)
        reject(new Error(`Asset ${id} cannot be played`))
      },
      { once: true }
    )
  })
}

export function releaseMedia(element: HTMLAudioElement): void {
  element.pause()
  element.removeAttribute('src')
  element.load()
}

function createMedia(id: number, signal: AbortSignal): HTMLAudioElement {
  const element = new Audio()
  element.crossOrigin = 'anonymous'
  element.preload = 'auto'
  element.src = assetUrl(id)
  signal.addEventListener('abort', () => releaseMedia(element), { once: true })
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

async function streamWhole(
  asset: Asset,
  destination: AudioNode,
  options: SourceOptions
): Promise<ReadPosition> {
  const { signal, from = 0, onError, onEnded } = options
  signal.throwIfAborted()
  const element = createMedia(asset.id, signal)
  element.loop = shouldLoop(asset, options)
  if (onEnded) element.addEventListener('ended', onEnded, { signal })
  // Before the metadata arrives, this sets where playback will start.
  if (from > 0) element.currentTime = from
  const source = AudioEngine.ctx.createMediaElementSource(element)
  source.connect(destination)
  signal.addEventListener('abort', () => source.disconnect(), { once: true })

  await element.play()
  element.addEventListener('error', onError, { signal })
  return () => element.currentTime
}

/** Streams the clip; a loop seeks back to its start behind a short fade. */
async function streamClip(
  asset: Asset,
  element: HTMLAudioElement,
  destination: AudioNode,
  options: SourceOptions
): Promise<ReadPosition> {
  const { signal, from, onError, onEnded } = options
  const source = AudioEngine.ctx.createMediaElementSource(element)
  const seam = AudioEngine.ctx.createGain()
  source.connect(seam).connect(destination)

  let { start, end } = resolveTrim(asset, element.duration)
  let timer: ReturnType<typeof setTimeout> | undefined
  let ending = false
  signal.addEventListener(
    'abort',
    () => {
      clearTimeout(timer)
      source.disconnect()
      seam.disconnect()
    },
    { once: true }
  )

  const finish = () => {
    if (shouldLoop(asset, options)) {
      element.currentTime = start
    } else {
      element.pause()
      onEnded?.()
    }
  }

  // Reads the element's own clock again each time, because it can stall.
  const watch = () => {
    clearTimeout(timer)
    const remaining = end - element.currentTime
    if (remaining > SEAM_FADE) {
      timer = setTimeout(watch, Math.min((remaining - SEAM_FADE) * 1000, WATCH_INTERVAL_MS))
      return
    }
    ending = true
    rampTo(seam.gain, 0, SEAM_FADE)
    timer = setTimeout(finish, SEAM_FADE * 1000 + 10)
  }

  element.currentTime = Math.min(Math.max(from ?? start, start), end)
  await element.play()
  signal.throwIfAborted()

  element.addEventListener('error', onError, { signal })
  element.addEventListener(
    'seeked',
    () => {
      ending = false
      rampTo(seam.gain, 1, SEAM_FADE)
      // Reaching the end of the file pauses the element.
      if (element.paused) {
        element.play().catch(() => {
          if (!signal.aborted) onError()
        })
      }
      watch()
    },
    { signal }
  )
  element.addEventListener(
    'ended',
    () => {
      if (ending) return
      clearTimeout(timer)
      ending = true
      // The real duration is only certain now.
      ;({ start, end } = resolveTrim(asset, element.currentTime))
      rampTo(seam.gain, 0, 0.001)
      finish()
    },
    { signal }
  )
  watch()
  return () => element.currentTime
}
