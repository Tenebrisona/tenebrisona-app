import { AudioEngine } from './AudioEngine'
import { DuckingController } from './DuckingController'
import { AssetPreview } from './AssetPreview'
import { busFor, startSource } from './AssetSource'
import { ClipCache } from './ClipCache'
import { clipBuffer } from './clip'
import { assertEffectLength } from './effect-limit'
import { rampTo } from './ramp'
import { assetUrl } from '../shared/local-audio'
import { isTrimmed, resolveTrim } from '../shared/trim'
import type { Asset } from '../shared/types/investigation.types'

const FADE_IN = 0.5
const FADE_OUT = 0.8
const STOP_FADE = 0.03 // short enough to feel immediate, long enough not to click

/** Why a playlist track is over: it reached its end, someone stopped it, or its file broke. */
export type TrackEnd = 'ended' | 'stopped' | 'failed'

/** Also a playlist track, which plays once and then calls `onDone`. */
interface Loop {
  asset: Asset
  abort: AbortController
  volume: GainNode
  fade: GainNode
  /** The same asset with its old cut, heard until this loop is ready. */
  replaces?: Loop
  onDone?: (end: TrackEnd) => void
}

interface OneShot {
  assetId: number
  source: AudioBufferSourceNode
  gain: GainNode
  /** Time of the AudioContext. */
  endsAt: number
}

export interface FireOptions {
  /** Time of the AudioContext. In the past, or left out, it plays as soon as it is ready. */
  at?: number
  /** Aborting it before the effect is heard gives the effect up. */
  signal?: AbortSignal
}

export type PlayingIds = ReadonlySet<number>

/**
 * AssetPlayer — plays the imported files.
 *
 * Music and ambience loop on the ambientBus. They are streamed, because decoding
 * a one-hour track would take over 1 GB of memory, unless they are cut and short
 * enough to loop from memory. Effects and voice lines are decoded ahead and kept
 * in a ClipCache, so they fire without delay, and duck the ambientBus.
 */
class AssetPlayerClass {
  private static instance: AssetPlayerClass
  private loops = new Map<number, Loop>()
  private oneShots = new Set<OneShot>()
  private clips = new ClipCache()
  private preloading: AbortController | null = null
  private listeners = new Set<() => void>()
  private stopAllListeners = new Set<() => void>()
  private loopFailedListeners = new Set<(asset: Asset) => void>()
  private playingIds: PlayingIds = new Set()
  /** Effects still loading; a cancelled one never plays. */
  private pending = new Set<{ assetId: number; cancelled: boolean }>()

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

  /** For what would start other sounds later. */
  onStopAll = (listener: () => void): (() => void) => {
    this.stopAllListeners.add(listener)
    return () => this.stopAllListeners.delete(listener)
  }

  /** For a loop that was on and whose file broke. A playlist learns it from its own track. */
  onLoopFailed = (listener: (asset: Asset) => void): (() => void) => {
    this.loopFailedListeners.add(listener)
    return () => this.loopFailedListeners.delete(listener)
  }

  getPlayingIds = (): PlayingIds => this.playingIds

  /**
   * Starts a loop. Ambiences add up; a new music replaces the current one.
   * Returns false if it was already on or was stopped while it loaded.
   */
  async startLoop(asset: Asset): Promise<boolean> {
    const current = this.loops.get(asset.id)
    if (current && !current.onDone) return false
    return this.launchLoop(asset, { replaces: this.takeOver(asset.id) })
  }

  /**
   * Plays a sound of any type once, as part of a playlist. It is stopped like a
   * loop. `onDone` is called once, unless this rejects because the file cannot be read.
   */
  async playTrack(asset: Asset, onDone: (end: TrackEnd) => void): Promise<boolean> {
    return this.launchLoop(asset, { replaces: this.takeOver(asset.id), onDone })
  }

  /** Call after new cut points are saved. A playing loop crossfades into them. */
  applyTrim(asset: Asset): void {
    this.clips.delete(asset.id)
    const current = this.loops.get(asset.id)
    if (!current) return
    // A replacement that is still loading is dropped; the audible loop stays.
    if (current.replaces) this.retireLoop(current)
    const { onDone } = current
    this.launchLoop(asset, { replaces: current.replaces ?? current, onDone }).catch((error: unknown) => {
      console.error('[AssetPlayer]', error)
      if (!this.loops.has(asset.id)) onDone?.('failed')
    })
  }

  stopLoop(id: number): void {
    const loop = this.loops.get(id)
    if (!loop) return
    this.loops.delete(id)
    this.retireLoop(loop)
    if (loop.replaces) this.retireLoop(loop.replaces)
    loop.onDone?.('stopped')
    this.notify()
  }

  /** Decodes effects ahead, one at a time, until the cache is full. A new call replaces the last one. */
  async preload(assets: Asset[]): Promise<void> {
    this.preloading?.abort()
    const preloading = new AbortController()
    this.preloading = preloading
    for (const asset of assets) {
      if (preloading.signal.aborted) return
      if (this.clips.get(asset.id, asset)) continue
      try {
        const buffer = await this.decodeClip(asset)
        if (preloading.signal.aborted) return
        if (!this.clips.hasRoomFor(buffer)) return
        this.clips.set(asset.id, asset, buffer)
      } catch (error) {
        // Firing it shows the problem to the user
        console.warn(`[AssetPlayer] could not preload asset ${asset.id}`, error)
      }
    }
  }

  cancelPreload(): void {
    this.preloading?.abort()
    this.preloading = null
  }

  /** Decodes an effect that will be needed soon. */
  async warm(asset: Asset): Promise<void> {
    try {
      await this.loadClip(asset)
    } catch (error) {
      // Firing it shows the problem to the user
      console.warn(`[AssetPlayer] could not preload asset ${asset.id}`, error)
    }
  }

  /** Fires an effect. Returns false if it was stopped while it loaded. */
  async fire(asset: Asset, { at = 0, signal }: FireOptions = {}): Promise<boolean> {
    const request = { assetId: asset.id, cancelled: false }
    this.pending.add(request)
    let buffer: AudioBuffer
    try {
      await AudioEngine.resume()
      buffer = await this.loadClip(asset)
    } finally {
      this.pending.delete(request)
    }
    if (request.cancelled) {
      this.clips.delete(asset.id)
      return false
    }

    if (signal?.aborted) return false

    const source = AudioEngine.createBufferSource(buffer)
    const gain = AudioEngine.ctx.createGain()
    gain.gain.value = asset.volume
    source.connect(gain).connect(busFor(asset.type))

    const now = AudioEngine.currentTime
    const endsAt = Math.max(at, now) + buffer.duration
    const oneShot: OneShot = { assetId: asset.id, source, gain, endsAt }
    source.onended = () => {
      source.disconnect()
      gain.disconnect()
      this.oneShots.delete(oneShot)
      this.notify()
    }

    DuckingController.duck(endsAt - now)
    source.start(at)
    this.oneShots.add(oneShot)
    // Once it is heard, it plays to the end
    signal?.addEventListener('abort', () => {
      if (AudioEngine.currentTime < at) this.stopOneShots((other) => other === oneShot)
    }, { once: true })
    this.notify()
    return true
  }

  setVolume(id: number, value: number): void {
    const now = AudioEngine.currentTime
    const loop = this.loops.get(id)
    loop?.volume.gain.setTargetAtTime(value, now, 0.05)
    loop?.replaces?.volume.gain.setTargetAtTime(value, now, 0.05)
    for (const oneShot of this.oneShots) {
      if (oneShot.assetId === id) oneShot.gain.gain.setTargetAtTime(value, now, 0.05)
    }
  }

  /** Stops an asset and drops its decoded audio, before it is edited or removed. */
  forget(id: number): void {
    this.stopLoop(id)
    for (const request of this.pending) if (request.assetId === id) request.cancelled = true
    this.stopOneShots((oneShot) => oneShot.assetId === id)
    this.clips.delete(id)
  }

  stopAll(): void {
    for (const request of this.pending) request.cancelled = true
    for (const id of [...this.loops.keys()]) this.stopLoop(id)
    this.stopOneShots(() => true)
    AssetPreview.stop()
    this.stopAllListeners.forEach((listener) => listener())
  }

  private stopOneShots(matches: (oneShot: OneShot) => boolean): void {
    const end = AudioEngine.currentTime + STOP_FADE
    const stopped = [...this.oneShots].filter(matches)
    if (stopped.length === 0) return
    for (const oneShot of stopped) {
      rampTo(oneShot.gain.gain, 0, STOP_FADE)
      oneShot.source.stop(end)
      oneShot.endsAt = end
    }
    // The ones stopped just before are still in the set, in their fade
    const lastEnd = Math.max(...[...this.oneShots].map((oneShot) => oneShot.endsAt))
    if (lastEnd > end) DuckingController.holdOnlyUntil(lastEnd)
    else DuckingController.release()
  }

  private async loadClip(asset: Asset): Promise<AudioBuffer> {
    const cached = this.clips.get(asset.id, asset)
    if (cached) return cached
    const buffer = await this.decodeClip(asset)
    this.clips.set(asset.id, asset, buffer)
    return buffer
  }

  private async decodeClip(asset: Asset): Promise<AudioBuffer> {
    // The library checks this too, but the file may have been replaced, or imported before the limit
    await assertEffectLength(assetUrl(asset.id))
    const file = await AudioEngine.decodeAsset(asset.id)
    return isTrimmed(asset) ? clipBuffer(AudioEngine.ctx, file, resolveTrim(asset, file.duration), 'oneshot') : file
  }

  /** What plays with this id now, to be replaced. The playlist that owned it learns that it lost it. */
  private takeOver(id: number): Loop | undefined {
    const current = this.loops.get(id)
    if (!current) return undefined
    const { onDone } = current
    current.onDone = undefined
    onDone?.('stopped')
    if (!current.replaces) return current
    // Still loading: only what is already heard needs a crossfade
    this.retireLoop(current)
    return current.replaces
  }

  /** A track reached its end, or the file broke. */
  private finishLoop(loop: Loop, end: 'ended' | 'failed'): void {
    const { id } = loop.asset
    if (this.loops.get(id) !== loop) {
      // The old cut of a loop that is still loading. Any other is already in its last fade
      if (this.loops.get(id)?.replaces === loop) this.disposeLoop(loop)
      return
    }
    // What was already read is still heard for a moment
    if (end === 'failed') this.retireLoop(loop)
    else this.disposeLoop(loop)
    this.loops.delete(id)
    if (loop.replaces) this.retireLoop(loop.replaces)
    loop.onDone?.(end)
    if (end === 'failed' && !loop.onDone) this.loopFailedListeners.forEach((listener) => listener(loop.asset))
    this.notify()
  }

  private async launchLoop(asset: Asset, { replaces, onDone }: Pick<Loop, 'replaces' | 'onDone'>): Promise<boolean> {
    const ctx = AudioEngine.ctx
    const volume = ctx.createGain()
    const fade = ctx.createGain()
    volume.gain.value = asset.volume
    fade.gain.value = 0
    volume.connect(fade).connect(busFor(asset.type))

    const loop: Loop = { asset, abort: new AbortController(), volume, fade, replaces, onDone }
    // Replacing a loop keeps its place in the map.
    this.loops.set(asset.id, loop)
    this.notify()

    try {
      await AudioEngine.resume()
      await startSource(asset, volume, {
        signal: loop.abort.signal,
        once: onDone !== undefined,
        onError: () => this.finishLoop(loop, 'failed'),
        onEnded: () => this.finishLoop(loop, 'ended')
      })
    } catch (error) {
      // Stopped or replaced while loading: whoever did it cleans up.
      if (this.loops.get(asset.id) !== loop) return false
      if (loop.replaces && !loop.replaces.abort.signal.aborted) {
        // The old cut is still heard: better than silence in the middle of a scene.
        this.loops.set(asset.id, loop.replaces)
        this.retireLoop(loop)
      } else {
        loop.onDone = undefined
        this.stopLoop(asset.id)
      }
      throw error
    }

    if (this.loops.get(asset.id) !== loop) return false
    rampTo(loop.fade.gain, 1, FADE_IN)
    if (loop.replaces) {
      this.retireLoop(loop.replaces)
      loop.replaces = undefined
    }
    if (asset.type === 'music') {
      // Map order is start order: a music started after this one must win.
      for (const other of [...this.loops.values()]) {
        if (other === loop) break
        if (other.asset.type === 'music') this.stopLoop(other.asset.id)
      }
    }
    return true
  }

  private retireLoop(loop: Loop): void {
    rampTo(loop.fade.gain, 0, FADE_OUT)
    setTimeout(() => this.disposeLoop(loop), FADE_OUT * 1000 + 100)
  }

  private disposeLoop(loop: Loop): void {
    loop.abort.abort()
    loop.volume.disconnect()
    loop.fade.disconnect()
  }

  private notify(): void {
    this.playingIds = new Set([...this.loops.keys(), ...[...this.oneShots].map((oneShot) => oneShot.assetId)])
    this.listeners.forEach((listener) => listener())
  }
}

export const AssetPlayer = AssetPlayerClass.getInstance()
