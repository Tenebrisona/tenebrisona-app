import { AudioEngine } from './AudioEngine'
import { MAX_DECODED_SECONDS, busFor, openMedia, releaseMedia, startSource } from './AssetSource'
import type { ReadPosition } from './AssetSource'
import { computePeaks } from './clip'
import { rampTo } from './ramp'
import type { Asset } from '../shared/types/investigation.types'

const PEAK_COUNT = 600
const FADE_IN = 0.005
const STOP_FADE = 0.03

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
  private decoded: { id: number; buffer: AudioBuffer } | null = null
  private playback: Playback | null = null

  private constructor() {}

  static getInstance(): AssetPreviewClass {
    if (!AssetPreviewClass.instance) {
      AssetPreviewClass.instance = new AssetPreviewClass()
    }
    return AssetPreviewClass.instance
  }

  /**
   * Reads the file once for the editor. Peaks are null when it is too long to
   * decode. Rejects with an AbortError if another open or close comes first.
   */
  async open(asset: Asset): Promise<{ duration: number; peaks: Float32Array | null }> {
    this.close()
    const opening = new AbortController()
    this.opening = opening

    const element = await openMedia(asset.id, opening.signal)
    const { duration } = element
    releaseMedia(element)
    if (!Number.isFinite(duration)) throw new Error(`Asset ${asset.id} does not declare its duration`)
    if (duration > MAX_DECODED_SECONDS) return { duration, peaks: null }

    const buffer = await AudioEngine.decodeAsset(asset.id)
    opening.signal.throwIfAborted()
    this.decoded = { id: asset.id, buffer }
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
    return { duration: buffer.duration, peaks: computePeaks(channels, PEAK_COUNT) }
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
      const position = await startSource(asset, volume, {
        signal: abort.signal,
        buffer: this.decoded?.id === asset.id ? this.decoded.buffer : null,
        from,
        onError: finish,
        onEnded: finish
      })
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
    this.decoded = null
  }

  private dispose({ abort, volume, fade }: Playback): void {
    abort.abort()
    volume.disconnect()
    fade.disconnect()
  }
}

export const AssetPreview = AssetPreviewClass.getInstance()
