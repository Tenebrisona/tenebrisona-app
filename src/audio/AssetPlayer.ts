import { AudioEngine } from './AudioEngine'
import { DuckingController } from './DuckingController'
import { AssetPreview } from './AssetPreview'
import { busFor, isLooped, startSource } from './AssetSource'
import type { ReadPosition } from './AssetSource'
import { ClipCache } from './ClipCache'
import type { StemClock } from './StemClock'
import { startStem } from './stem-source'
import { SpeedClock } from './SpeedClock'
import { AssetChain, NO_DRAW, drawShot, fadeOr, placed, speedOf, volumeOf } from './asset-chain'
import type { Draw } from './asset-chain'
import { clipBuffer } from './clip'
import { assertEffectLength } from './effect-limit'
import { echoOf, fadeOutAt, openLinkedVoice, readLinkedVoice } from './linked-voice'
import type { LinkedVoice } from './linked-voice'
import { rampTo } from './ramp'
import { assetUrl } from '../shared/local-audio'
import { isTrimmed, resolveTrim } from '../shared/trim'
import type { Asset } from '../shared/types/investigation.types'

/** For a loop without fades of its own, or that must be gone soon. */
const FADE_IN = 0.5
const FADE_OUT = 0.8
const STOP_FADE = 0.03 // short enough to feel immediate, long enough not to click

/** Why a playlist track is over: it reached its end, someone stopped it, or its file broke. */
export type TrackEnd = 'ended' | 'stopped' | 'failed'

/** Also a playlist track, which plays once and then calls `onDone`. */
interface Loop {
  asset: Asset
  /** Of an effect or a voice line in a playlist, kept until it ends. */
  draw: Draw
  abort: AbortController
  volume: GainNode
  chain: AssetChain
  fade: GainNode
  /** After the fade: how loud a scene wants it, over the volume of the sound, which stays as it is. */
  mix: GainNode
  gain: number
  /** The music that it is a layer of. Null for a sound of its own. */
  stems: StemClock | null
  /** Before the volume. Null for a sound that plays clean. */
  voice: LinkedVoice | null
  speed: number
  /** Null until it is heard. */
  read: ReadPosition | null
  startedAt: number
  /** Time of the AudioContext; Infinity for a loop, or while it is not known. */
  endsAt: number
  /** Seconds of the fade that belongs to the sound. A crossfade has none. */
  fadeIn: number
  /** When its last fade is over, and what will clean it up then. */
  goneAt: number
  disposal?: ReturnType<typeof setTimeout>
  /** The same asset with its old cut, heard until this loop is ready. */
  replaces?: Loop
  onDone?: (end: TrackEnd) => void
}

interface OneShot {
  asset: Asset
  /** Of the scene that fired it, over the volume of the sound. */
  mix: number
  draw: Draw
  source: AudioBufferSourceNode
  gain: GainNode
  chain: AssetChain
  /** Before the gain. Null for a sound that plays clean. */
  voice: LinkedVoice | null
  clock: SpeedClock
  /** Times of the AudioContext. */
  startsAt: number
  endsAt: number
  /** In its last fade: it does not count as playing anymore. */
  isStopping: boolean
  /** When that fade is over. */
  stopsAt: number
  /** The file ended, and only the echo of its voice or of its room is heard. That does not count as playing either. */
  isOver: boolean
  disposal?: ReturnType<typeof setTimeout>
}

interface PendingShot {
  assetId: number
  isScene: boolean
  cancelled: boolean
  /** The file or its cut changed: what is being decoded is of no use. */
  isStale: boolean
}

export interface FireOptions {
  /**
   * Time of the AudioContext, for a scene. In the past, or left out, it plays as soon as it is ready.
   * A scene always fires: there, an effect that would stop on the second shot starts again.
   */
  at?: number
  /** Aborting it before the effect is heard gives the effect up. */
  signal?: AbortSignal
  /** From 0 to 1, for the pitch, then the volume and then the side of this shot. */
  random?: () => number
  /** From 0 to 1, over the volume of the sound. */
  gain?: number
}

/** How a scene wants a loop. It never touches the volume of the sound. */
export interface LoopMix {
  /** From 0 to 1, over the volume of the sound. */
  gain?: number
  /** Seconds to come in or, if it is already on, to reach the new gain. For a music, also for the one that leaves. */
  fade?: number
  /**
   * Makes it a layer of one music. Layers with the same clock add up and play in step, also the ones
   * with a gain of 0, which wait for their moment in silence. Any other music takes the place of all of them.
   */
  stems?: StemClock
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
  /** Stopped, and still heard in their last fade. */
  private retiring = new Set<Loop>()
  private oneShots = new Set<OneShot>()
  private clips = new ClipCache()
  private preloading: AbortController | null = null
  private listeners = new Set<() => void>()
  private stopAllListeners = new Set<() => void>()
  private loopFailedListeners = new Set<(asset: Asset) => void>()
  private playingIds: PlayingIds = new Set()
  /** Effects still loading; a cancelled one never plays. */
  private pending = new Set<PendingShot>()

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
   * Returns false if it was already on, and then only its mix changes, or was stopped while it loaded.
   */
  async startLoop(asset: Asset, { gain, fade, stems }: LoopMix = {}): Promise<boolean> {
    const current = this.loops.get(asset.id)
    if (current && !current.onDone && current.stems === (stems ?? null)) {
      if (gain !== undefined) this.setLoopGain(asset.id, gain, fade)
      return false
    }
    return this.launchLoop(asset, { replaces: this.takeOver(asset.id), gain, seconds: fade, stems })
  }

  /** The layers of a music that still play, heard or not. */
  stemsOf(clock: StemClock): number[] {
    return [...this.loops.values()].filter(({ stems }) => stems === clock).map(({ asset }) => asset.id)
  }

  /** The music that a sound is a layer of now. */
  clockOf(id: number): StemClock | null {
    return this.loops.get(id)?.stems ?? null
  }

  /** Every layer. What the Keeper made a music of its own by now is not one. */
  stopStems(seconds?: number): void {
    for (const { asset, stems } of [...this.loops.values()]) if (stems) this.stopLoop(asset.id, seconds)
  }

  /** The layers still loading, which would come in over the music that was chosen after them. */
  dropLoadingStems(keep: ReadonlySet<number>, seconds?: number): void {
    for (const { asset, stems, read } of [...this.loops.values()]) if (stems && !read && !keep.has(asset.id)) this.stopLoop(asset.id, seconds)
  }

  /** The gain of a scene. The volume of the sound does not change. */
  setLoopGain(id: number, gain: number, seconds = STOP_FADE): void {
    const loop = this.loops.get(id)
    for (const one of [loop, loop?.replaces]) {
      if (!one || one.gain === gain) continue
      one.gain = gain
      rampTo(one.mix.gain, gain, seconds)
    }
    // A layer in silence does not count as playing
    if (loop?.stems) this.notify()
  }

  /**
   * Plays a sound of any type once, as part of a playlist. It is stopped like a
   * loop. `onDone` is called once, unless this rejects because the file cannot be read.
   */
  async playTrack(
    asset: Asset, onDone: (end: TrackEnd) => void, { gain, fade, random = Math.random }: Omit<LoopMix, 'stems'> & Pick<FireOptions, 'random'> = {}
  ): Promise<boolean> {
    const draw = isLooped(asset.type) ? NO_DRAW : drawShot(random)
    return this.launchLoop(asset, { replaces: this.takeOver(asset.id), onDone, draw, gain, seconds: fade })
  }

  /**
   * Call after a new cut, or a new end of the introduction, is saved. A playing loop crossfades into it: from
   * the start of the cut or, when only the introduction changed, from where it is.
   */
  applyTrim(asset: Asset): void {
    this.clips.delete(asset.id)
    this.applyToShots(asset)
    const current = this.loops.get(asset.id)
    if (!current) return
    const { asset: old, read, replaces } = current
    const hasOnlyNewIntro = old.intro_end_ms !== asset.intro_end_ms && old.file_path === asset.file_path &&
      old.start_ms === asset.start_ms && old.end_ms === asset.end_ms
    this.relaunch(current, asset, hasOnlyNewIntro ? (read ?? replaces?.read)?.() : undefined)
  }

  /**
   * Call after the fades, pitch, filter, pan or the way to fire are saved. What plays changes at once,
   * in a short ramp. Only a stream whose speed changed crossfades into another, from where it is.
   */
  applySound(asset: Asset): void {
    this.applyToShots(asset)
    const loop = this.loops.get(asset.id)
    if (!loop) return
    const speed = speedOf(asset, loop.draw)
    if (speed !== loop.speed) {
      const heard = loop.read ?? loop.replaces?.read
      // At another speed, a layer has another place in its music
      if (loop.stems || !loop.read?.setSpeed) return this.relaunch(loop, asset, heard?.())
      loop.speed = speed
      loop.read.setSpeed(speed)
    }
    loop.asset = asset
    loop.chain.update(placed(asset, loop.draw))
    loop.replaces?.chain.update(placed(asset, loop.draw))
    if (loop.draw !== NO_DRAW) this.setLoopVolume(loop, asset.volume)
    this.scheduleFades(loop)
  }

  /** Fades out in the time of the sound, or in `seconds`. */
  stopLoop(id: number, seconds?: number): void {
    const loop = this.loops.get(id)
    if (loop) this.endLoop(loop, seconds ?? fadeOr(loop.asset.fade_out_ms, FADE_OUT))
  }

  /** Every music that loops by itself. A track belongs to its playlist. */
  stopMusic(seconds?: number): void {
    for (const loop of [...this.loops.values()]) if (loop.asset.type === 'music' && !loop.onDone) this.stopLoop(loop.asset.id, seconds)
  }

  /** The shots of an effect, still loading or heard. */
  stopEffect(id: number): void {
    for (const request of this.pending) if (request.assetId === id) request.cancelled = true
    this.stopOneShots((oneShot) => oneShot.asset.id === id)
  }

  /** Decodes effects ahead, one at a time, until the cache is full. A new call replaces the last one. */
  async preload(assets: Asset[]): Promise<void> {
    this.preloading?.abort()
    const preloading = new AbortController()
    this.preloading = preloading
    for (const asset of assets) {
      if (preloading.signal.aborted) return
      // The voice of a line takes a moment to be measured, too
      await readLinkedVoice(asset)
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

  /** Fires an effect. Returns false if it was stopped while it loaded, or if this shot was the one that stops it. */
  async fire(asset: Asset, { at, signal, random = Math.random, gain: mix = 1 }: FireOptions = {}): Promise<boolean> {
    const isScene = at !== undefined
    if (asset.retrigger_mode === 'toggle' && !isScene && this.toggleOff(asset)) return false
    // The last shot asked for is the one that is heard, whichever loads first
    if (asset.retrigger_mode === 'restart') this.cancelPending(asset.id)
    const request: PendingShot = { assetId: asset.id, isScene, cancelled: false, isStale: false }
    this.pending.add(request)
    let buffer: AudioBuffer
    let voiceParams: Awaited<ReturnType<typeof readLinkedVoice>>
    try {
      await AudioEngine.resume()
      ;[buffer, voiceParams] = await Promise.all([this.loadClip(asset), readLinkedVoice(asset)])
    } finally {
      this.pending.delete(request)
    }
    if (request.isStale) this.clips.delete(asset.id)
    if (request.cancelled || signal?.aborted) return false
    if (asset.retrigger_mode !== 'overlap') this.stopOneShots((other) => other.asset.id === asset.id)

    const source = AudioEngine.createBufferSource(buffer)
    const gain = AudioEngine.ctx.createGain()
    const hasJitter = asset.pitch_jitter_cents > 0 || asset.volume_jitter_db > 0 || asset.pan_jitter > 0
    const draw = hasJitter ? drawShot(random) : NO_DRAW
    const speed = speedOf(asset, draw)
    if (speed !== 1) source.playbackRate.value = speed
    gain.gain.value = volumeOf(asset, draw) * mix
    const voice = voiceParams && openLinkedVoice(voiceParams, asset, gain)
    source.connect(voice?.input ?? gain)

    const now = AudioEngine.currentTime
    const startsAt = Math.max(at ?? 0, now)
    const clock = new SpeedClock(0, speed, startsAt)
    const oneShot: OneShot = {
      asset, mix, draw, source, gain, voice, clock, startsAt,
      chain: new AssetChain(gain, busFor(asset.type), placed(asset, draw)),
      endsAt: clock.timeOf(buffer.duration),
      isStopping: false,
      stopsAt: Infinity,
      isOver: false
    }
    fadeShot(oneShot)
    source.onended = () => this.endShot(oneShot)

    if (asset.duck_ambient) DuckingController.duck(oneShot.endsAt - now)
    source.start(startsAt)
    this.oneShots.add(oneShot)
    // Once it is heard, it plays to the end
    signal?.addEventListener('abort', () => {
      if (AudioEngine.currentTime < startsAt) this.stopOneShots((other) => other === oneShot)
    }, { once: true })
    this.notify()
    return true
  }

  setVolume(id: number, value: number): void {
    const now = AudioEngine.currentTime
    const loop = this.loops.get(id)
    if (loop) this.setLoopVolume(loop, value)
    for (const oneShot of this.oneShots) {
      if (oneShot.asset.id !== id || oneShot.isStopping) continue
      oneShot.asset = { ...oneShot.asset, volume: value }
      oneShot.gain.gain.setTargetAtTime(volumeOf(oneShot.asset, oneShot.draw) * oneShot.mix, now, 0.05)
    }
  }

  private setLoopVolume({ asset, draw, volume, replaces }: Loop, value: number): void {
    const level = volumeOf({ ...asset, volume: value }, draw)
    for (const { gain } of replaces ? [volume, replaces.volume] : [volume]) gain.setTargetAtTime(level, AudioEngine.currentTime, 0.05)
  }

  /** Stops an asset and drops its decoded audio, before it is edited or removed. */
  forget(id: number): void {
    const loop = this.loops.get(id)
    if (loop) this.endLoop(loop)
    this.hurryRetiring(id)
    for (const request of this.pending) if (request.assetId === id) request.cancelled = request.isStale = true
    this.stopOneShots((oneShot) => oneShot.asset.id === id)
    this.clips.delete(id)
  }

  /** Fast, however long the sounds take to fade out. */
  stopAll(): void {
    for (const request of this.pending) request.cancelled = true
    for (const loop of [...this.loops.values()]) this.endLoop(loop)
    this.hurryRetiring()
    this.stopOneShots(() => true)
    AssetPreview.stop()
    this.stopAllListeners.forEach((listener) => listener())
  }

  /** The file ended or was stopped. Its echo goes on. */
  private endShot(oneShot: OneShot): void {
    oneShot.source.disconnect()
    oneShot.isOver = true
    const seconds = echoOf(oneShot.asset, oneShot.voice) > 0 ? goneAt(oneShot) - AudioEngine.currentTime : 0
    if (seconds > 0) this.disposeShotAfter(oneShot, seconds)
    else this.disposeShot(oneShot)
    this.notify()
  }

  private disposeShotAfter(oneShot: OneShot, seconds: number): void {
    clearTimeout(oneShot.disposal)
    oneShot.disposal = setTimeout(() => this.disposeShot(oneShot), seconds * 1000 + 50)
  }

  private disposeShot(oneShot: OneShot): void {
    this.oneShots.delete(oneShot)
    const disconnect = () => oneShot.chain.disconnect()
    if (oneShot.voice) oneShot.voice.close(disconnect)
    else disconnect()
  }

  private stopOneShots(matches: (oneShot: OneShot) => boolean, seconds = STOP_FADE): void {
    const end = AudioEngine.currentTime + seconds
    const stopped = [...this.oneShots].filter((oneShot) => matches(oneShot) && !(oneShot.isStopping && goneAt(oneShot) <= end))
    if (stopped.length === 0) return
    const wereDucking = stopped.some(isDucking)
    for (const oneShot of stopped) {
      rampTo(oneShot.gain.gain, 0, seconds)
      oneShot.chain.hush(seconds)
      if (oneShot.isOver) this.disposeShotAfter(oneShot, seconds)
      else oneShot.source.stop(end)
      oneShot.endsAt = Math.min(oneShot.endsAt, end)
      oneShot.stopsAt = end
      oneShot.isStopping = true
    }
    if (wereDucking) this.holdDucking()
    this.notify()
  }

  /** The music is down only until the last effect that lowers it. */
  private holdDucking(): void {
    const ends = [...this.oneShots].filter(isDucking).map((oneShot) => oneShot.endsAt)
    if (ends.length > 0) DuckingController.holdOnlyUntil(Math.max(...ends))
    else DuckingController.release()
  }

  /** What the Keeper hears or waits for goes away. False when there is nothing, and the effect must play. */
  private toggleOff(asset: Asset): boolean {
    const wasPending = this.cancelPending(asset.id)
    const isOn = [...this.oneShots].some((oneShot) => oneShot.asset.id === asset.id && isPlaying(oneShot))
    if (isOn) {
      this.stopOneShots((oneShot) => oneShot.asset.id === asset.id && !oneShot.isStopping, fadeOr(asset.fade_out_ms, STOP_FADE))
    }
    return wasPending || isOn
  }

  /** Gives up the shots still loading, but never the ones of a scene. */
  private cancelPending(id: number): boolean {
    const waiting = [...this.pending].filter((request) => request.assetId === id && !request.isScene && !request.cancelled)
    for (const request of waiting) request.cancelled = true
    return waiting.length > 0
  }

  private applyToShots(asset: Asset): void {
    const shots = [...this.oneShots].filter((oneShot) => oneShot.asset.id === asset.id && isPlaying(oneShot))
    if (shots.length === 0) return
    const wasDucking = shots.some(isDucking)
    for (const oneShot of shots) {
      const speed = speedOf(asset, oneShot.draw)
      const hasNewSpeed = speed !== speedOf(oneShot.asset, oneShot.draw)
      oneShot.asset = asset
      if (hasNewSpeed) {
        oneShot.clock.change(oneShot.source.playbackRate, speed)
        oneShot.endsAt = oneShot.clock.timeOf(oneShot.source.buffer!.duration)
      }
      rampTo(oneShot.gain.gain, volumeOf(asset, oneShot.draw) * oneShot.mix, STOP_FADE)
      oneShot.chain.update(placed(asset, oneShot.draw))
      fadeShot(oneShot)
    }
    if (wasDucking || asset.duck_ambient) this.holdDucking()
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
    else if (echoOf(loop.asset, loop.voice) > 0) this.ringOut(loop, echoOf(loop.asset, loop.voice))
    else this.disposeLoop(loop)
    this.loops.delete(id)
    if (loop.replaces) this.retireLoop(loop.replaces)
    loop.onDone?.(end)
    if (end === 'failed' && !loop.onDone) this.loopFailedListeners.forEach((listener) => listener(loop.asset))
    this.notify()
  }

  /** Crossfades a loop into the same asset with other settings. `from` is in seconds of the file. */
  private relaunch(current: Loop, asset: Asset, from?: number): void {
    // A replacement that is still loading is dropped; the audible loop stays.
    if (current.replaces) this.retireLoop(current)
    const { onDone, draw } = current
    this.launchLoop(asset, { replaces: current.replaces ?? current, onDone, draw, from, stems: current.stems ?? undefined }).catch((error: unknown) => {
      console.error('[AssetPlayer]', error)
      if (!this.loops.has(asset.id)) onDone?.('failed')
    })
  }

  private async launchLoop(
    asset: Asset,
    { replaces, onDone, draw = NO_DRAW, from, gain = replaces?.gain ?? 1, seconds, stems }:
      Pick<Loop, 'replaces' | 'onDone'> & Pick<LoopMix, 'gain' | 'stems'> & { draw?: Draw; from?: number; seconds?: number }
  ): Promise<boolean> {
    // The same sound in a long fade would be heard under this one
    this.hurryRetiring(asset.id)
    const ctx = AudioEngine.ctx
    const volume = ctx.createGain()
    const fade = ctx.createGain()
    const mix = ctx.createGain()
    volume.gain.value = volumeOf(asset, draw)
    fade.gain.value = 0
    mix.gain.value = gain
    const chain = new AssetChain(volume, fade, placed(asset, draw))
    fade.connect(mix)
    mix.connect(busFor(asset.type))

    const loop: Loop = {
      asset, draw, abort: new AbortController(), volume, chain, fade, mix, gain, stems: stems ?? null, voice: null, speed: speedOf(asset, draw), read: null,
      startedAt: 0, endsAt: Infinity, fadeIn: replaces?.read ? 0 : asset.fade_in_ms / 1000, goneAt: Infinity, replaces, onDone
    }
    const seat = stems?.join(loop.abort.signal)
    // Replacing a loop keeps its place in the map. A layer that leaves its music, or goes into one, is a new start.
    if (replaces && replaces.stems !== loop.stems) this.loops.delete(asset.id)
    this.loops.set(asset.id, loop)
    this.notify()

    try {
      await AudioEngine.resume()
      const voiceParams = await readLinkedVoice(asset)
      loop.abort.signal.throwIfAborted()
      if (voiceParams) loop.voice = openLinkedVoice(voiceParams, asset, volume)
      const input = loop.voice?.input ?? volume
      const { signal } = loop.abort
      const onError = () => this.finishLoop(loop, 'failed')
      if (seat) {
        const read = await startStem(asset, input, { signal, onError, speed: loop.speed, seat })
        loop.startedAt = read.startsAt
        loop.read = read
      } else {
        loop.read = await startSource(asset, input, {
          signal,
          once: onDone !== undefined,
          from,
          speed: loop.speed,
          onEndsAt: (time) => {
            loop.endsAt = time
            if (loop.read) this.scheduleFades(loop)
          },
          onError,
          onEnded: () => this.finishLoop(loop, 'ended')
        })
        loop.startedAt = AudioEngine.currentTime
      }
    } catch (error) {
      // The other layers do not wait for this one
      if (seat) loop.abort.abort()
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
    this.scheduleFades(loop)
    const fadeSeconds = seconds ?? (loop.fadeIn > 0 ? STOP_FADE : FADE_IN)
    if (seat) {
      // It is only heard in a moment, with the others
      loop.fade.gain.setValueAtTime(0, loop.startedAt)
      loop.fade.gain.linearRampToValueAtTime(1, loop.startedAt + fadeSeconds)
    } else rampTo(loop.fade.gain, 1, fadeSeconds)
    if (loop.replaces) {
      this.retireLoop(loop.replaces)
      loop.replaces = undefined
    }
    if (asset.type === 'music') {
      // Map order is start order: a music started after this one must win.
      for (const other of [...this.loops.values()]) {
        if (other === loop) break
        if (other.asset.type === 'music' && !(stems && other.stems === stems)) this.stopLoop(other.asset.id, seconds)
      }
    }
    return true
  }

  /** Only a track has an end to fade before. A loop fades out when it is stopped. */
  private scheduleFades({ chain, voice, asset, startedAt, endsAt, fadeIn }: Loop): void {
    chain.setFades({ start: startedAt, fadeIn, ...fadeOutAt(asset, voice, endsAt) })
  }

  private endLoop(loop: Loop, seconds = quickFadeOf(loop)): void {
    this.loops.delete(loop.asset.id)
    this.retireLoop(loop, seconds)
    if (loop.replaces) this.retireLoop(loop.replaces, seconds)
    loop.onDone?.('stopped')
    this.notify()
  }

  private hurryRetiring(id?: number): void {
    for (const loop of this.retiring) if (id === undefined || loop.asset.id === id) this.retireLoop(loop)
  }

  private retireLoop(loop: Loop, seconds = quickFadeOf(loop)): void {
    const goneAt = AudioEngine.currentTime + seconds
    if (goneAt >= loop.goneAt) return
    loop.goneAt = goneAt
    clearTimeout(loop.disposal)
    this.retiring.add(loop)
    rampTo(loop.fade.gain, 0, seconds)
    loop.disposal = setTimeout(() => this.disposeLoop(loop), seconds * 1000 + 100)
  }

  /** The file ended, and its echo did not. */
  private ringOut(loop: Loop, seconds: number): void {
    loop.goneAt = AudioEngine.currentTime + seconds
    this.retiring.add(loop)
    loop.disposal = setTimeout(() => this.disposeLoop(loop), seconds * 1000 + 100)
  }

  private disposeLoop(loop: Loop): void {
    clearTimeout(loop.disposal)
    this.retiring.delete(loop)
    loop.abort.abort()
    const disconnect = () => {
      loop.chain.disconnect()
      loop.fade.disconnect()
      loop.mix.disconnect()
    }
    if (loop.voice) loop.voice.close(disconnect)
    else disconnect()
  }

  private notify(): void {
    const sounding = [...this.oneShots].filter(isPlaying)
    this.playingIds = new Set([...[...this.loops.values()].filter(isHeard).map(({ asset }) => asset.id), ...sounding.map((oneShot) => oneShot.asset.id)])
    this.listeners.forEach((listener) => listener())
  }
}

const isHeard = ({ stems, gain }: Loop) => stems === null || gain > 0
const isPlaying = ({ isStopping, isOver }: OneShot) => !isStopping && !isOver
const isDucking = (oneShot: OneShot) => oneShot.asset.duck_ambient === 1 && isPlaying(oneShot)
/** When nothing of it is heard anymore. */
const goneAt = ({ stopsAt, endsAt, asset, voice }: OneShot) => Math.min(stopsAt, endsAt + echoOf(asset, voice))
const quickFadeOf = ({ asset }: Loop) => Math.min(FADE_OUT, fadeOr(asset.fade_out_ms, FADE_OUT))

function fadeShot({ chain, voice, asset, startsAt, endsAt }: OneShot): void {
  chain.setFades({ start: startsAt, fadeIn: asset.fade_in_ms / 1000, ...fadeOutAt(asset, voice, endsAt) })
}

export const AssetPlayer = AssetPlayerClass.getInstance()
