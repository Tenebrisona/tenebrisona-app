import { AudioEngine } from './AudioEngine'
import { AssetChain, NO_DRAW, drawShot, placed, speedOf, volumeOf } from './asset-chain'
import type { Draw } from './asset-chain'
import { MAX_DECODED_SECONDS, isLooped, openMedia, previewBusFor, releaseMedia, startSource } from './AssetSource'
import type { ReadPosition } from './AssetSource'
import { computePeaks } from './clip'
import { FileScan } from './peaks/FileScan'
import { playScan } from './peaks/play-scan'
import { echoOf, fadeOutAt, openLinkedVoice, readLinkedVoice } from './linked-voice'
import type { LinkedVoice } from './linked-voice'
import { progressOf } from './playback-progress'
import { rampTo } from './ramp'
import { earsReady } from './spatial-dsp'
import type { Asset } from '../shared/types/investigation.types'

const PEAK_COUNT = 600
const FADE_IN = 0.005
const STOP_FADE = 0.03
/** What cannot change while it plays starts again once the slider rests this long. */
const RESTART_DELAY_MS = 150
/** The browser and our own reading may disagree this much about the duration. */
const DURATION_TOLERANCE = 1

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
  | { kind: 'memory'; id: number; buffer: AudioBuffer }
  | { kind: 'stream'; id: number; scan: FileScan }
  | { kind: 'element'; id: number }

interface Playback {
  /** The draft as it is heard. */
  asset: Asset
  /** The draft as it was when this started. */
  started: Asset
  draw: Draw
  abort: AbortController
  volume: GainNode
  chain: AssetChain
  fade: GainNode
  /** Before the volume. Null for a draft that plays clean. */
  voice: LinkedVoice | null
  speed: number
  /** Null until it is heard. */
  read: ReadPosition | null
  startedAt: number
  /** Time of the AudioContext; Infinity for a loop. */
  endsAt: number
  /** Seconds. */
  fadeIn: number
  /** The same draft at its old speed, heard until this one is ready. */
  replaces: Playback | null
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
  /** Ended, with the echo of their voices still heard. */
  private readonly ringing = new Map<Playback, ReturnType<typeof setTimeout>>()
  private restarting: ReturnType<typeof setTimeout> | undefined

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
      if (buffer && Math.abs(buffer.duration - duration) <= DURATION_TOLERANCE) {
        this.opened = { kind: 'memory', id: asset.id, buffer }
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

  /** Plays the draft with its own cut points, volume, type and sound. Its fade in is only heard from the start. */
  async play(asset: Asset, from?: number): Promise<void> {
    this.stop()
    const draw = isLooped(asset.type) ? NO_DRAW : drawShot(Math.random)
    await this.launch(asset, draw, { from, fadeIn: from === undefined ? asset.fade_in_ms / 1000 : 0, replaces: null })
  }

  /** Changes the sound, the introduction or the voice of the draft while it plays. Another cut or type needs another `play`. */
  update(asset: Asset): void {
    const { playback } = this
    // The change may arrive late, over the preview of another sound
    if (playback?.asset.id !== asset.id) return
    playback.asset = asset
    // Once it is ready, `launch` brings it to the last draft
    if (!playback.read) return
    playback.chain.update(placed(asset, playback.draw))
    rampTo(playback.volume.gain, volumeOf(asset, playback.draw), STOP_FADE)
    clearTimeout(this.restarting)
    const speed = speedOf(asset, playback.draw)
    if (speed !== playback.speed && playback.read.setSpeed) {
      playback.speed = speed
      playback.read.setSpeed(speed)
    }
    if (speed !== playback.speed || needsRestart(playback.started, asset)) {
      this.restarting = setTimeout(() => {
        if (this.playback !== playback) return
        this.launch(playback.asset, playback.draw, { from: playback.read?.(), fadeIn: 0, replaces: playback })
          .catch((error: unknown) => console.error('[AssetPreview]', error))
      }, RESTART_DELAY_MS)
    }
    scheduleFades(playback)
  }

  private async launch(
    asset: Asset,
    draw: Draw,
    { from, fadeIn, replaces }: { from?: number } & Pick<Playback, 'fadeIn' | 'replaces'>
  ): Promise<void> {
    const ctx = AudioEngine.ctx
    const abort = new AbortController()
    const volume = ctx.createGain()
    const fade = ctx.createGain()
    volume.gain.value = volumeOf(asset, draw)
    fade.gain.value = 0
    const chain = new AssetChain(volume, fade, placed(asset, draw), { isLoop: isLooped(asset.type) })
    fade.connect(previewBusFor(asset.type))
    const playback: Playback = {
      asset, started: asset, draw, abort, volume, chain, fade, voice: null, speed: speedOf(asset, draw),
      read: null, startedAt: 0, endsAt: Infinity, fadeIn, replaces
    }
    this.playback = playback

    const finish = () => {
      if (this.playback === playback) this.playback = null
      this.dispose(playback)
    }
    /** The file ended, and its echo did not. */
    const ringOut = () => {
      const echo = echoOf(playback.asset, playback.voice)
      if (echo === 0 || this.playback !== playback) return finish()
      this.playback = null
      this.ringing.set(playback, setTimeout(() => {
        this.ringing.delete(playback)
        this.dispose(playback)
      }, echo * 1000 + 50))
    }
    try {
      await AudioEngine.resume()
      if (asset.spatial_path !== 'off') await earsReady()
      if (this.playback !== playback) return
      const voiceParams = await readLinkedVoice(asset)
      if (this.playback !== playback) return
      if (voiceParams) playback.voice = openLinkedVoice(voiceParams, asset, volume)
      const read = await this.start(playback, finish, ringOut, from)
      if (this.playback !== playback) return
      playback.startedAt = AudioEngine.currentTime
      playback.read = read
      scheduleFades(playback)
      rampTo(fade.gain, 1, replaces ? STOP_FADE : FADE_IN)
      if (playback.replaces) this.retire(playback.replaces)
      playback.replaces = null
      if (playback.asset !== asset) this.update(playback.asset)
    } catch (error) {
      // Stopped or replaced while loading: stop() cleans up.
      if (this.playback !== playback) return
      finish()
      throw error
    }
  }

  stop(): void {
    const playback = this.playback
    clearTimeout(this.restarting)
    for (const [ended, timer] of this.ringing) {
      clearTimeout(timer)
      this.retire(ended)
    }
    this.ringing.clear()
    if (!playback) return
    this.playback = null
    this.retire(playback)
    if (playback.replaces) this.retire(playback.replaces)
  }

  /** Seconds in the original file, or null when nothing is playing. */
  position(): number | null {
    const { playback } = this
    return (playback?.read ?? playback?.replaces?.read)?.() ?? null
  }

  /** How far the preview of this sound is, as `AssetPlayer.getProgress`. */
  getProgress = (id: number): number | null => {
    const { playback } = this
    if (playback?.asset.id !== id) return null
    return progressOf(playback.read ? playback : playback.replaces ?? playback)
  }

  close(): void {
    this.stop()
    this.opening?.abort()
    this.opening = null
    this.scan?.close()
    this.scan = null
    this.opened = null
  }

  private retire(playback: Playback): void {
    rampTo(playback.fade.gain, 0, STOP_FADE)
    setTimeout(() => this.dispose(playback), STOP_FADE * 1000 + 50)
  }

  private dispose({ abort, chain, fade, voice, replaces }: Playback): void {
    abort.abort()
    const disconnect = () => {
      chain.disconnect()
      fade.disconnect()
    }
    if (voice) voice.close(disconnect)
    else disconnect()
    if (replaces) this.dispose(replaces)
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
    this.opened = { kind: 'memory', id: asset.id, buffer }
    update({ progress: 1, duration: buffer.duration, peaks: peaksOf(buffer) })
  }

  private async start(playback: Playback, onError: () => void, onEnded: () => void, from?: number): Promise<ReadPosition> {
    const { asset, volume, voice, speed, abort: { signal } } = playback
    const to = voice?.input ?? volume
    const onEndsAt = (time: number) => {
      playback.endsAt = time
      if (playback.read) scheduleFades(playback)
    }
    const options = { signal, from, speed, onError, onEnded, onEndsAt }
    const opened = this.opened?.id === asset.id ? this.opened : null
    if (opened?.kind === 'stream') {
      return playScan(opened.scan, asset, to, { ...options, loops: isLooped(asset.type) })
    }
    return startSource(asset, to, { ...options, buffer: opened?.kind === 'memory' ? opened.buffer : null })
  }
}

const needsRestart = (started: Asset, asset: Asset) => isLooped(asset.type)
  ? started.intro_end_ms !== asset.intro_end_ms
  : started.linked_voice_preset_id !== asset.linked_voice_preset_id

function scheduleFades({ chain, voice, asset, startedAt, endsAt, fadeIn }: Playback): void {
  chain.setFades({ start: startedAt, fadeIn, ...fadeOutAt(asset, voice, endsAt) })
}

function peaksOf(buffer: AudioBuffer): Float32Array {
  return computePeaks(Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)), PEAK_COUNT)
}

export const AssetPreview = AssetPreviewClass.getInstance()
