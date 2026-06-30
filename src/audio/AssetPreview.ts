import { AudioEngine } from './AudioEngine'
import { MAX_DECODED_SECONDS, busFor, isLooped, openMedia, releaseMedia, startSource } from './AssetSource'
import type { ReadPosition } from './AssetSource'
import { clipBuffer, computePeaks } from './clip'
import { FileScan } from './peaks/FileScan'
import { playStream } from './peaks/stream-playback'
import { rampTo } from './ramp'
import { resolveTrim } from '../shared/trim'
import type { Asset } from '../shared/types/investigation.types'

const PEAK_COUNT = 600
const FADE_IN = 0.005
const STOP_FADE = 0.03
/** A media element that disagrees this much about the duration seeks to the wrong places. */
const DURATION_TOLERANCE = 0.5

/** What is known of the file so far. Without a duration it is still being read. */
export interface PreviewFile {
  /** From 0 to 1, of the step under way. */
  progress: number
  duration?: number
  /** Null when the wave cannot be drawn. */
  peaks?: Float32Array | null
}

/** How the file is played: from memory, from pieces read as they are needed, or left to a media element. */
type Opened =
  | { kind: 'memory'; id: number; buffer: AudioBuffer; canStream: boolean }
  | { kind: 'stream'; id: number; scan: FileScan }
  | { kind: 'element'; id: number }

interface Playback {
  abort: AbortController
  volume: GainNode
  fade: GainNode
  position: ReadPosition | null
}

/**
 * AssetPreview — plays a draft of one asset in the editor. It is independent
 * from AssetPlayer: it does not duck, replace the music or count as playing.
 */
class AssetPreviewClass {
  private static instance: AssetPreviewClass
  private opening: AbortController | null = null
  private scan: FileScan | null = null
  private opened: Opened | null = null
  private playback: Playback | null = null

  private constructor() {}

  static getInstance(): AssetPreviewClass {
    if (!AssetPreviewClass.instance) {
      AssetPreviewClass.instance = new AssetPreviewClass()
    }
    return AssetPreviewClass.instance
  }

  /**
   * Reads the file for the editor, telling what it finds as it goes. Rejects
   * when the file has no audio, or with an AbortError after `close` or another open.
   */
  async open(asset: Asset, onUpdate: (file: PreviewFile) => void): Promise<void> {
    this.close()
    const opening = new AbortController()
    this.opening = opening
    const { signal } = opening
    const scan = new FileScan()
    this.scan = scan
    const update = (file: PreviewFile) => {
      if (!signal.aborted) onUpdate(file)
    }

    let duration: number
    try {
      duration = await scan.open(asset.id, (progress) => update({ progress }))
    } catch (error) {
      signal.throwIfAborted()
      // A variant this does not read may still be one the browser plays
      console.warn('[AssetPreview]', error)
      return this.openByBrowser(asset, signal, update)
    }
    signal.throwIfAborted()

    if (duration <= MAX_DECODED_SECONDS) {
      const buffer = await AudioEngine.decodeAsset(asset.id).catch(() => null)
      signal.throwIfAborted()
      // The browser stops early on some broken headers; then only our reading has the whole file
      if (buffer && Math.abs(buffer.duration - duration) <= DURATION_TOLERANCE * 2) {
        const canStream = !(await this.elementAgrees(asset.id, buffer.duration, signal))
        this.opened = { kind: 'memory', id: asset.id, buffer, canStream }
        update({ progress: 1, duration: buffer.duration, peaks: peaksOf(buffer) })
        scan.close()
        return
      }
    }

    this.opened = { kind: 'stream', id: asset.id, scan }
    update({ progress: 0, duration, peaks: new Float32Array(PEAK_COUNT) })
    try {
      await scan.peaks(PEAK_COUNT, (peaks, progress) => update({ progress, duration, peaks }))
    } catch (error) {
      signal.throwIfAborted()
      // Nothing was decoded: this computer cannot play it
      this.opened = null
      throw error
    }
  }

  /** Plays the draft with its own cut points, volume and type. */
  async play(asset: Asset, from?: number): Promise<void> {
    this.stop()
    const ctx = AudioEngine.ctx
    const abort = new AbortController()
    const volume = ctx.createGain()
    const fade = ctx.createGain()
    volume.gain.value = asset.volume
    fade.gain.value = 0
    volume.connect(fade).connect(busFor(asset.type))
    const playback: Playback = { abort, volume, fade, position: null }
    this.playback = playback

    const finish = () => {
      if (this.playback === playback) this.playback = null
      this.dispose(playback)
    }
    try {
      await AudioEngine.resume()
      if (this.playback !== playback) return
      const position = await this.start(asset, volume, abort.signal, finish, from)
      if (this.playback !== playback) return
      playback.position = position
      rampTo(fade.gain, 1, FADE_IN)
    } catch (error) {
      // Stopped or replaced while loading: stop() cleans up.
      if (this.playback !== playback) return
      finish()
      throw error
    }
  }

  stop(): void {
    const playback = this.playback
    if (!playback) return
    this.playback = null
    rampTo(playback.fade.gain, 0, STOP_FADE)
    setTimeout(() => this.dispose(playback), STOP_FADE * 1000 + 50)
  }

  /** Seconds in the original file, or null when nothing is playing. */
  position(): number | null {
    return this.playback?.position?.() ?? null
  }

  close(): void {
    this.stop()
    this.opening?.abort()
    this.opening = null
    this.scan?.close()
    this.scan = null
    this.opened = null
  }

  private dispose({ abort, volume, fade }: Playback): void {
    abort.abort()
    volume.disconnect()
    fade.disconnect()
  }

  private async openByBrowser(asset: Asset, signal: AbortSignal, update: (file: PreviewFile) => void): Promise<void> {
    const element = await openMedia(asset.id, signal)
    const { duration } = element
    releaseMedia(element)
    if (!Number.isFinite(duration) || duration <= 0) throw new Error(`Asset ${asset.id} does not declare its duration`)
    if (duration > MAX_DECODED_SECONDS) {
      this.opened = { kind: 'element', id: asset.id }
      update({ progress: 1, duration, peaks: null })
      return
    }
    const buffer = await AudioEngine.decodeAsset(asset.id)
    signal.throwIfAborted()
    this.opened = { kind: 'memory', id: asset.id, buffer, canStream: false }
    update({ progress: 1, duration: buffer.duration, peaks: peaksOf(buffer) })
  }

  private async elementAgrees(id: number, duration: number, signal: AbortSignal): Promise<boolean> {
    try {
      const element = await openMedia(id, signal)
      const agrees = Math.abs(element.duration - duration) <= DURATION_TOLERANCE
      releaseMedia(element)
      return agrees
    } catch {
      signal.throwIfAborted()
      return false
    }
  }

  private async start(
    asset: Asset,
    destination: AudioNode,
    signal: AbortSignal,
    finish: () => void,
    from?: number
  ): Promise<ReadPosition> {
    const opened = this.opened?.id === asset.id ? this.opened : null
    if (opened?.kind === 'stream') return this.startStream(opened.scan, asset, destination, signal, finish, from)
    // The element cannot be trusted to seek in this file, so the loop is played from memory too
    if (opened?.kind === 'memory' && opened.canStream && isLooped(asset.type)) {
      return startFromMemory(opened.buffer, asset, destination, signal, from)
    }
    return startSource(asset, destination, {
      signal,
      buffer: opened?.kind === 'memory' ? opened.buffer : null,
      from,
      onError: finish,
      onEnded: finish
    })
  }

  private startStream(
    scan: FileScan,
    asset: Asset,
    destination: AudioNode,
    signal: AbortSignal,
    finish: () => void,
    from?: number
  ): Promise<ReadPosition> {
    const { start, end } = resolveTrim(asset, asset.end_ms === null ? Number.MAX_SAFE_INTEGER : asset.end_ms / 1000)
    return new Promise((resolve, reject) => {
      let hasStarted = false
      const stream = playStream(
        scan,
        { start, end, from: Math.min(Math.max(from ?? start, start), end), loop: isLooped(asset.type) },
        destination,
        {
          onStart: () => {
            hasStarted = true
            resolve(stream.position)
          },
          onEnded: finish,
          onError: () => {
            // Before that, whoever waits for the start must hear of it: `finish` would look like a stop
            if (hasStarted) finish()
            else reject(new Error(`Asset ${asset.id} cannot be played`))
          }
        }
      )
      signal.addEventListener(
        'abort',
        () => {
          stream.stop()
          reject(signal.reason)
        },
        { once: true }
      )
    })
  }
}

function peaksOf(buffer: AudioBuffer): Float32Array {
  return computePeaks(Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)), PEAK_COUNT)
}

function startFromMemory(
  buffer: AudioBuffer,
  asset: Asset,
  destination: AudioNode,
  signal: AbortSignal,
  from?: number
): ReadPosition {
  const trim = resolveTrim(asset, buffer.duration)
  const source = AudioEngine.createBufferSource(clipBuffer(AudioEngine.ctx, buffer, trim, 'loop'))
  source.loop = true
  source.connect(destination)
  source.onended = () => source.disconnect()
  const length = source.buffer!.duration
  const offset = Math.min(Math.max((from ?? trim.start) - trim.start, 0), length)
  const startedAt = AudioEngine.currentTime
  source.start(0, offset)
  signal.addEventListener('abort', () => source.stop(), { once: true })
  return () => trim.start + ((offset + AudioEngine.currentTime - startedAt) % length)
}

export const AssetPreview = AssetPreviewClass.getInstance()
