import { AudioEngine } from './AudioEngine'
import { DuckingController } from './DuckingController'
import { assetUrl } from '../shared/local-audio'
import type { Asset } from '../shared/types/investigation.types'

const FADE_IN = 0.5
const FADE_OUT = 0.8
const STOP_FADE = 0.03 // short enough to feel immediate, long enough not to click
const MAX_CACHED_SECONDS = 30

interface Loop {
  asset: Asset
  element: HTMLAudioElement
  source: MediaElementAudioSourceNode
  volume: GainNode
  fade: GainNode
}

interface OneShot {
  assetId: number
  source: AudioBufferSourceNode
  gain: GainNode
}

export type PlayingIds = ReadonlySet<number>

/**
 * AssetPlayer — plays the imported files.
 *
 * Music and ambience loop on the ambientBus and are streamed, because decoding
 * a one-hour track would take over 1 GB of memory. Effects and voice lines are
 * decoded once, so they fire without delay, and duck the ambientBus.
 */
class AssetPlayerClass {
  private static instance: AssetPlayerClass
  private loops = new Map<number, Loop>()
  private oneShots = new Set<OneShot>()
  private buffers = new Map<number, AudioBuffer>()
  private listeners = new Set<() => void>()
  private playingIds: PlayingIds = new Set()
  private stopCount = 0

  private constructor() {}

  static getInstance(): AssetPlayerClass {
    if (!AssetPlayerClass.instance) {
      AssetPlayerClass.instance = new AssetPlayerClass()
    }
    return AssetPlayerClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getPlayingIds = (): PlayingIds => this.playingIds

  /** Starts a loop. Ambiences add up; a new music replaces the current one. */
  async startLoop(asset: Asset): Promise<void> {
    if (this.loops.has(asset.id)) return

    const ctx = AudioEngine.ctx
    const element = new Audio()
    element.crossOrigin = 'anonymous'
    element.loop = true
    element.src = assetUrl(asset.id)

    const source = ctx.createMediaElementSource(element)
    const volume = ctx.createGain()
    const fade = ctx.createGain()
    volume.gain.value = asset.volume
    fade.gain.value = 0
    source.connect(volume).connect(fade).connect(AudioEngine.bus.ambientBus)

    const loop: Loop = { asset, element, source, volume, fade }
    this.loops.set(asset.id, loop)
    this.notify()

    try {
      await AudioEngine.resume()
      await element.play()
    } catch (error) {
      // Stopped while loading: stopLoop has already cleaned up.
      if (this.loops.get(asset.id) !== loop) return
      this.loops.delete(asset.id)
      this.disposeLoop(loop)
      this.notify()
      throw error
    }

    if (this.loops.get(asset.id) !== loop) return
    // From here on, an error means that the file became unreadable.
    element.addEventListener('error', () => {
      if (this.loops.get(asset.id) === loop) this.stopLoop(asset.id)
    })
    this.rampFade(loop, 1, FADE_IN)
    if (asset.type === 'music') {
      // Map order is start order: a music started after this one must win.
      for (const other of [...this.loops.values()]) {
        if (other === loop) break
        if (other.asset.type === 'music') this.stopLoop(other.asset.id)
      }
    }
  }

  stopLoop(id: number): void {
    const loop = this.loops.get(id)
    if (!loop) return
    this.loops.delete(id)
    this.rampFade(loop, 0, FADE_OUT)
    setTimeout(() => this.disposeLoop(loop), FADE_OUT * 1000 + 100)
    this.notify()
  }

  /** Fires an effect. Returns false if everything was stopped while it loaded. */
  async fire(asset: Asset): Promise<boolean> {
    const stopCount = this.stopCount
    await AudioEngine.resume()
    const buffer = await this.loadBuffer(asset.id)
    if (stopCount !== this.stopCount) return false

    const source = AudioEngine.createBufferSource(buffer)
    const gain = AudioEngine.ctx.createGain()
    gain.gain.value = asset.volume
    source.connect(gain).connect(asset.type === 'voice' ? AudioEngine.bus.voiceBus : AudioEngine.bus.sfxBus)

    const oneShot: OneShot = { assetId: asset.id, source, gain }
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      this.oneShots.delete(oneShot)
      this.notify()
    }

    DuckingController.duck(buffer.duration)
    source.start()
    this.oneShots.add(oneShot)
    this.notify()
    return true
  }

  setVolume(id: number, value: number): void {
    const now = AudioEngine.currentTime
    this.loops.get(id)?.volume.gain.setTargetAtTime(value, now, 0.05)
    for (const oneShot of this.oneShots) {
      if (oneShot.assetId === id) oneShot.gain.gain.setTargetAtTime(value, now, 0.05)
    }
  }

  /** Stops an asset and drops its decoded audio, before it is edited or removed. */
  forget(id: number): void {
    this.stopLoop(id)
    this.stopOneShots((oneShot) => oneShot.assetId === id)
    this.buffers.delete(id)
  }

  stopAll(): void {
    this.stopCount++
    for (const id of [...this.loops.keys()]) this.stopLoop(id)
    this.stopOneShots(() => true)
  }

  private stopOneShots(matches: (oneShot: OneShot) => boolean): void {
    const now = AudioEngine.currentTime
    const stopped = [...this.oneShots].filter(matches)
    if (stopped.length === 0) return
    for (const { source, gain } of stopped) {
      gain.gain.cancelScheduledValues(now)
      gain.gain.setValueAtTime(gain.gain.value, now)
      gain.gain.linearRampToValueAtTime(0, now + STOP_FADE)
      source.stop(now + STOP_FADE)
    }
    if (stopped.length === this.oneShots.size) DuckingController.release()
  }

  private async loadBuffer(id: number): Promise<AudioBuffer> {
    const cached = this.buffers.get(id)
    if (cached) return cached
    const buffer = await AudioEngine.decodeAsset(id)
    if (buffer.duration <= MAX_CACHED_SECONDS) this.buffers.set(id, buffer)
    return buffer
  }

  private rampFade(loop: Loop, value: number, seconds: number): void {
    const gain = loop.fade.gain
    const now = AudioEngine.currentTime
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(gain.value, now)
    gain.linearRampToValueAtTime(value, now + seconds)
  }

  private disposeLoop(loop: Loop): void {
    loop.element.pause()
    loop.element.removeAttribute('src')
    loop.element.load()
    loop.source.disconnect()
    loop.volume.disconnect()
    loop.fade.disconnect()
  }

  private notify(): void {
    this.playingIds = new Set([...this.loops.keys(), ...[...this.oneShots].map((oneShot) => oneShot.assetId)])
    this.listeners.forEach((listener) => listener())
  }
}

export const AssetPlayer = AssetPlayerClass.getInstance()
