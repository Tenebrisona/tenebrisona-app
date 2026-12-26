import { AudioEngine } from './AudioEngine'
import { DuckingController } from './DuckingController'
import { AssetPreview } from './AssetPreview'
import { busFor, isLooped, startSource } from './AssetSource'
import type { ReadPosition } from './AssetSource'
import { ClipCache } from './ClipCache'
import type { StemClock } from './StemClock'
import { startStem } from './stem-source'
import { Submix } from './Submix'
import { SpeedClock } from './SpeedClock'
import { AssetChain, NO_DRAW, drawShot, fadeOr, moved, placed, speedOf, volumeOf } from './asset-chain'
import type { Draw } from './asset-chain'
import { clipBuffer } from './clip'
import { assertEffectLength } from './effect-limit'
import { echoOf, fadeOutAt, openLinkedVoice, readLinkedVoice } from './linked-voice'
import type { LinkedVoice } from './linked-voice'
import { BRIDGE_SHAPES, leadSeconds, OPEN_HZ, planMusicTransition } from './music-transition-plan'
import type { Sweep, TransitionPlan } from './music-transition-plan'
import { glideTo, rampEqualPowerIn, rampEqualPowerOut, rampTo, sweepTo } from './ramp'
import { earsReady } from './spatial-dsp'
import { assetUrl } from '../shared/local-audio'
import type { SpatialMotion } from '../shared/spatial'
import { resolveLoop } from './loop-range'
import { progressOf, shareOf } from './playback-progress'
import { isTrimmed, resolveTrim } from '../shared/trim'
import type { Asset } from '../shared/types/investigation.types'

/** For a loop without fades of its own, or that must be gone soon. */
const FADE_IN = 0.5
const FADE_OUT = 0.8
const STOP_FADE = 0.03 // short enough to feel immediate, long enough not to click

/** The next track of a playlist is asked for this long before it comes in, for its file to open. */
const OPEN_AHEAD = 3
/** What a music takes to come back when the one that would replace it was given up. */
const COME_BACK = 0.1
/** For the sweep of the filter to be surely over before it is set to let everything through. */
const SETTLED = 0.1
/** The slope of a filter without a peak at the cut, in the dB that Web Audio asks for. */
const FLAT_Q = -3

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
  /**
   * Between the fade and the mix. At half the sample rate it lets everything through, and only a change of music
   * closes it. It is there from the start: the audio thread may run between a connect and a disconnect, and the
   * sound would be heard twice in that block, as a click.
   */
  veil: BiquadFilterNode
  /** Gives the music its own speed back. */
  settling?: ReturnType<typeof setTimeout>
  /** Another music comes over it, and its fade is already on the way. */
  isLeaving: boolean
  /** It waits for the beat of the music that it replaces, which nothing has stopped yet. */
  waiting: { outgoing: Loop[]; stop: () => void } | null
  /** Still in the fade that this one brought. Whoever stops this one stops them too. */
  leftovers: Loop[]
  /** As it was asked for, to be asked again when it changes before it is heard. */
  options: LaunchOptions
  /** Saved while it was leaving. It only matters if it comes back. */
  changed?: { asset: Asset; keepsPlace: boolean }
  /** For a track: when to ask for the next one. */
  approach: { crossfadeMs: number; tell: () => void } | null
  approachTimer?: ReturnType<typeof setTimeout>
  /** Ends an endless track. */
  endless?: ReturnType<typeof setTimeout>
}

interface OneShot {
  asset: Asset
  /** Of the scene that fired it, over the volume of the sound. */
  mix: number
  /** For a sound that has no way of its own. */
  motion?: SpatialMotion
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
  /** The way around the head of a sound that has none of its own. */
  motion?: SpatialMotion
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
  /** False changes the music at once, without waiting for the beat. */
  sync?: boolean
}

export interface TrackOptions extends Omit<LoopMix, 'stems'> {
  /** Repeats until it is stopped, as a playlist with only this track. See `finishPass`. */
  isEndless?: boolean
  /** The track that this one replaces, of any type. */
  after?: number
  /** `after` is near its end, and this one comes in before it. Left out, the Keeper asked for this one. */
  isAtEnd?: boolean
  /** How long the tracks of the playlist overlap. */
  crossfadeMs?: number
  /** Called right before the one that it replaces is over. */
  onHeard?: () => void
  /** Called a little before the next track must come in. Not for a crossfade of 0. */
  onApproachingEnd?: () => void
}

interface LaunchOptions extends Pick<Loop, 'replaces' | 'onDone'>, TrackOptions, Pick<LoopMix, 'stems'> {
  draw?: Draw
  /** Seconds of the file. */
  from?: number
  /** The same sound with other settings: nothing changes for the others. */
  isRelaunch?: boolean
  approach?: Loop['approach']
}

export type PlayingIds = ReadonlySet<number>

/**
 * AssetPlayer — plays the imported files.
 *
 * Music and ambience loop on the ambientBus, each through its input of the Submix. They are streamed, because decoding
 * a one-hour track would take over 1 GB of memory, unless they are cut and short
 * enough to loop from memory. Effects and voice lines are decoded ahead and kept
 * in a ClipCache, so they fire without delay, and duck the ambientBus.
 */
class AssetPlayerClass {
  private static instance: AssetPlayerClass
  private loops = new Map<number, Loop>()
  /** Stopped, and still heard in their last fade. */
  private retiring = new Set<Loop>()
  /** How each music in layers came in over another one. */
  private stemChanges = new WeakMap<StemClock, { at: number; plan: TransitionPlan }>()
  private oneShots = new Set<OneShot>()
  private clips = new ClipCache()
  private preloading: AbortController | null = null
  private listeners = new Set<() => void>()
  private stopAllListeners = new Set<() => void>()
  private loopFailedListeners = new Set<(asset: Asset) => void>()
  private playingIds: PlayingIds = new Set()
  /** Effects still loading; a cancelled one never plays. */
  private pending = new Set<PendingShot>()

  private constructor() {
    // An effect that nobody hears does not keep the music down, and one that comes back does
    Submix.onHeardChange(() => {
      if ([...this.oneShots].some((oneShot) => oneShot.asset.duck_ambient === 1 && isPlaying(oneShot))) this.holdDucking()
    })
  }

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
   * How far a sound is, from 0 to 1, or null when there is nothing to tell. For whoever draws it: it is read on
   * every frame, and nobody is told when it changes. Of an effect fired many times, the last shot that is heard.
   */
  getProgress = (id: number): number | null => {
    const now = AudioEngine.currentTime
    let last: OneShot | null = null
    for (const oneShot of this.oneShots) {
      if (oneShot.asset.id !== id || !isPlaying(oneShot)) continue
      // A scene fires ahead of time, and what is heard goes first
      if (!last || last.startsAt > now || (oneShot.startsAt <= now && oneShot.startsAt >= last.startsAt)) last = oneShot
    }
    if (last) return shareOf(now - last.startsAt, last.endsAt - last.startsAt)

    const loop = this.loops.get(id)
    if (!loop) return null
    // While a new cut loads, the old one is heard
    const heard = loop.read ? loop : loop.replaces ?? loop
    const { options, approach } = heard
    // For the music, a track is over when the next one comes in
    const crossfadeMs = isLooped(heard.asset.type) ? (approach ?? options).crossfadeMs ?? 0 : 0
    return progressOf(heard, {
      lead: crossfadeMs > 0 && heard.endsAt !== Infinity ? leadOf(heard, crossfadeMs) : 0,
      repeats: options.isEndless || heard.endsAt === Infinity
    })
  }

  /**
   * Starts a loop. Ambiences add up; a new music replaces the current one.
   * Returns false if it was already on, and then only its mix changes, or was stopped while it loaded.
   */
  async startLoop(asset: Asset, { gain, fade, sync, stems }: LoopMix = {}): Promise<boolean> {
    const current = this.loops.get(asset.id)
    if (current && !current.onDone && current.stems === (stems ?? null)) {
      if (gain !== undefined) this.setLoopGain(asset.id, gain, fade)
      return false
    }
    return this.launchLoop(asset, { replaces: this.takeOver(asset.id), gain, fade, sync, stems })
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

  loopGain(id: number): number {
    return this.loops.get(id)?.gain ?? 1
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
  async playTrack(asset: Asset, onDone: (end: TrackEnd) => void, { random = Math.random, ...options }: TrackOptions & Pick<FireOptions, 'random'> = {}): Promise<boolean> {
    const draw = isLooped(asset.type) ? NO_DRAW : drawShot(random)
    return this.launchLoop(asset, { ...options, draw, replaces: this.takeOver(asset.id), onDone })
  }

  /** An endless track ends with the pass that is heard, and says so. False when nobody knows how long it is. */
  finishPass(id: number): boolean {
    const loop = this.loops.get(id)
    const { duration_ms, end_ms } = loop?.asset ?? {}
    const duration = duration_ms ?? end_ms
    if (!loop?.read || duration === null || duration === undefined) return false
    const { end } = resolveLoop(loop.asset, duration / 1000, true)
    const seconds = Math.max(0, end - loop.read()) / loop.speed
    loop.endsAt = AudioEngine.currentTime + seconds
    loop.endless = setTimeout(() => {
      if (this.loops.get(id) !== loop) return
      const { onDone } = loop
      loop.onDone = undefined
      this.endLoop(loop, STOP_FADE)
      onDone?.('ended')
    }, seconds * 1000)
    this.watchEnd(loop)
    return true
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
    if (!loop) return
    if (seconds === undefined) this.endLoop(loop, fadeOr(loop.asset.fade_out_ms, FADE_OUT))
    // Another sound may come in during that time
    else this.endLoop(loop, seconds, true)
  }

  /** The Keeper pressed stop: at once, unless the sound has a fade of its own. */
  cutLoop(id: number): void {
    const loop = this.loops.get(id)
    if (loop) this.endLoop(loop, fadeOr(loop.asset.fade_out_ms, STOP_FADE))
  }

  /** Shortens the last fade of what was already stopped. What leaves for a music that goes on keeps its crossfade. */
  hurryStopped(seconds: number): void {
    const kept = new Set([...this.loops.values()].flatMap(({ leftovers }) => leftovers))
    for (const loop of this.retiring) if (!kept.has(loop)) this.retireLoop(loop, seconds)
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
  async fire(asset: Asset, { at, signal, random = Math.random, gain: mix = 1, motion }: FireOptions = {}): Promise<boolean> {
    const isScene = at !== undefined
    if (asset.retrigger_mode === 'toggle' && !isScene && this.toggleOff(asset)) return false
    // The last shot asked for is the one that is heard, whichever loads first
    if (asset.retrigger_mode === 'restart') this.cancelPending(asset.id)
    const isMoving = moved(asset, motion).spatial_path !== 'off'
    const request: PendingShot = { assetId: asset.id, isScene, cancelled: false, isStale: false }
    this.pending.add(request)
    let buffer: AudioBuffer
    let voiceParams: Awaited<ReturnType<typeof readLinkedVoice>>
    try {
      await AudioEngine.resume()
      ;[buffer, voiceParams] = await Promise.all([this.loadClip(asset), readLinkedVoice(asset), isMoving && earsReady()])
    } finally {
      this.pending.delete(request)
    }
    if (request.isStale) this.clips.delete(asset.id)
    if (request.cancelled || signal?.aborted) return false
    if (asset.retrigger_mode !== 'overlap') this.stopOneShots((other) => other.asset.id === asset.id)

    const source = AudioEngine.createBufferSource(buffer)
    const gain = AudioEngine.ctx.createGain()
    const hasDraw = isMoving || asset.pitch_jitter_cents > 0 || asset.volume_jitter_db > 0 || asset.pan_jitter > 0
    const draw = hasDraw ? drawShot(random) : NO_DRAW
    const speed = speedOf(asset, draw)
    if (speed !== 1) source.playbackRate.value = speed
    gain.gain.value = volumeOf(asset, draw) * mix
    const voice = voiceParams && openLinkedVoice(voiceParams, asset, gain)
    source.connect(voice?.input ?? gain)

    const now = AudioEngine.currentTime
    const startsAt = Math.max(at ?? 0, now)
    const clock = new SpeedClock(0, speed, startsAt)
    const oneShot: OneShot = {
      asset, mix, motion, draw, source, gain, voice, clock, startsAt,
      chain: new AssetChain(gain, busFor(asset.type), placed(moved(asset, motion), draw)),
      endsAt: clock.timeOf(buffer.duration),
      isStopping: false,
      stopsAt: Infinity,
      isOver: false
    }
    fadeShot(oneShot)
    source.onended = () => this.endShot(oneShot)

    if (isDucking(oneShot)) DuckingController.duck(oneShot.endsAt - now)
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
    for (const loop of [...this.loops.values()]) {
      // Stopping one may already have stopped another
      if (this.loops.get(loop.asset.id) === loop) this.endLoop(loop, STOP_FADE)
    }
    this.hurryRetiring(undefined, STOP_FADE)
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
      oneShot.chain.update(placed(moved(asset, oneShot.motion), oneShot.draw))
      fadeShot(oneShot)
    }
    if (wasDucking || shots.some(isDucking)) this.holdDucking()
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
    // Another music is about to take its place, and holds on to it
    if (current.isLeaving) {
      current.changed = { asset, keepsPlace: from !== undefined }
      return
    }
    const { onDone, gain, draw } = current
    const isHeard = current.read !== null && !current.waiting
    // A replacement that is still loading is dropped; the audible loop stays.
    if (current.replaces) this.retireLoop(current)
    const replaces = current.replaces ?? current
    // Whoever asked for one that was not heard yet still waits for it
    const options: LaunchOptions = isHeard
      ? { replaces, onDone, draw, stems: current.stems ?? undefined, from, isRelaunch: true, approach: current.approach }
      : { ...current.options, replaces, onDone, gain, from: from ?? current.options.from }
    this.launchLoop(asset, options).catch((error: unknown) => {
      console.error('[AssetPlayer]', error)
      if (!this.loops.has(asset.id)) onDone?.('failed')
    })
  }

  private async launchLoop(asset: Asset, options: LaunchOptions): Promise<boolean> {
    // One that was not heard yet gives its place, and the music that it would replace goes on
    if (options.replaces?.waiting) {
      this.retireLoop(options.replaces)
      if (options.replaces.stems !== (options.stems ?? null)) this.loops.delete(asset.id)
      return this.launchLoop(asset, { gain: options.replaces.gain, ...options, replaces: undefined })
    }
    const { replaces, onDone, draw = NO_DRAW, stems, from, gain = replaces?.gain ?? 1, fade: seconds } = options
    const { isEndless = false, onHeard, crossfadeMs = 0, onApproachingEnd } = options
    // The same sound in a long fade would be heard under this one
    this.hurryRetiring(asset.id)
    const ctx = AudioEngine.ctx
    const volume = ctx.createGain()
    const fade = ctx.createGain()
    const mix = ctx.createGain()
    volume.gain.value = volumeOf(asset, draw)
    fade.gain.value = 0
    mix.gain.value = gain
    const chain = new AssetChain(volume, fade, placed(asset, draw), { isLoop: isLooped(asset.type) })
    const veil = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: ctx.sampleRate / 2, Q: FLAT_Q })
    fade.connect(veil)
    veil.connect(mix)
    mix.connect(busFor(asset.type, { isTrack: onDone !== undefined }))

    const loop: Loop = {
      asset, draw, abort: new AbortController(), volume, chain, fade, mix, gain, stems: stems ?? null, voice: null, speed: speedOf(asset, draw), read: null,
      startedAt: 0, endsAt: Infinity, fadeIn: replaces?.read ? 0 : asset.fade_in_ms / 1000, goneAt: Infinity, replaces, onDone,
      veil, isLeaving: false, waiting: null, leftovers: replaces?.leftovers ?? [], options,
      approach: options.approach ?? (onApproachingEnd && crossfadeMs > 0 ? { crossfadeMs, tell: onApproachingEnd } : null)
    }
    let plan: TransitionPlan | null = null
    let startsAt = 0
    // The first one that is ready chooses the moment for all of them
    const seat = stems?.join(loop.abort.signal, (earliest) => this.planStems(stems, earliest))
    // Replacing a loop keeps its place in the map. A layer that leaves its music, or goes into one, is a new start.
    if (replaces && replaces.stems !== loop.stems) this.loops.delete(asset.id)
    this.loops.set(asset.id, loop)
    this.notify()

    try {
      await AudioEngine.resume()
      if (asset.spatial_path !== 'off') await earsReady()
      const voiceParams = await readLinkedVoice(asset)
      loop.abort.signal.throwIfAborted()
      if (voiceParams) loop.voice = openLinkedVoice(voiceParams, asset, volume)
      const input = loop.voice?.input ?? volume
      const { signal } = loop.abort
      const onError = () => this.finishLoop(loop, 'failed')
      if (seat && stems) {
        const read = await startStem(asset, input, { signal, onError, speed: loop.speed, seat })
        loop.startedAt = read.startsAt
        loop.read = read
        const change = this.stemChanges.get(stems)
        // One that is late finds the change already made
        if (!options.isRelaunch && change && change.at >= read.startsAt) plan = change.plan
      } else {
        const read = await startSource(asset, input, {
          signal,
          once: onDone !== undefined && !isEndless,
          from,
          speed: loop.speed,
          onEndsAt: (time) => {
            loop.endsAt = time
            if (!loop.read) return
            this.scheduleFades(loop)
            this.watchEnd(loop)
          },
          startAt: (earliest) => {
            plan = this.planChange(loop, options, earliest)
            if (!plan) return undefined
            startsAt = AudioEngine.currentTime + plan.wait
            return startsAt
          },
          onError,
          onEnded: () => this.finishLoop(loop, 'ended')
        })
        loop.startedAt = Math.max(startsAt, AudioEngine.currentTime)
        loop.read = read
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
    if (plan) return this.changeMusic(loop, plan, options)
    this.watchEnd(loop)
    this.scheduleFades(loop)
    if (seconds !== undefined && isLooped(asset.type)) rampEqualPowerIn(loop.fade.gain, 1, loop.startedAt, seconds)
    else {
      const fadeSeconds = seconds ?? (loop.fadeIn > 0 ? STOP_FADE : FADE_IN)
      if (seat) {
        // It is only heard in a moment, with the others
        loop.fade.gain.setValueAtTime(0, loop.startedAt)
        loop.fade.gain.linearRampToValueAtTime(1, loop.startedAt + fadeSeconds)
      } else rampTo(loop.fade.gain, 1, fadeSeconds)
    }
    onHeard?.()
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
    if (options.after !== undefined && options.after !== asset.id) this.stopLoop(options.after, seconds)
    return true
  }

  /** What goes away when this one is heard. The map is in the order of start: a music started after this one must win. */
  private replacedBy(loop: Loop, after?: number): Loop[] {
    const older = new Set<Loop>()
    for (const other of this.loops.values()) {
      if (other === loop) break
      if (loop.asset.type === 'music' && other.asset.type === 'music' && !isSameMusic(loop, other)) older.add(other)
    }
    // A layer that becomes a music of its own, or the other way around, is another music with the same file
    if (loop.replaces && loop.replaces.stems !== loop.stems) older.add(loop.replaces)
    const previous = after === undefined ? undefined : after === loop.asset.id ? loop.replaces : this.loops.get(after)
    if (previous) older.add(previous)
    return [...older]
  }

  /** Null when no music is heard for this one to follow. */
  private planChange(loop: Loop, options: LaunchOptions, earliest: number, replaced = this.replacedBy(loop, options.after)): TransitionPlan | null {
    const { isRelaunch, isAtEnd, fade, sync, crossfadeMs = 0 } = options
    if (isRelaunch || !isLooped(loop.asset.type)) return null
    const last = replaced.filter((other) => other.read && !other.waiting && isLooped(other.asset.type)).at(-1)
    if (!last) return null
    const outgoing = last.stems ? this.mainStem(last.stems) ?? last : last
    return planMusicTransition({
      outgoing: outgoing.asset,
      incoming: loop.asset,
      position: outgoing.read!(),
      speed: outgoing.speed,
      remaining: Math.max(0, outgoing.endsAt - AudioEngine.currentTime),
      lead: isAtEnd ? leadOf(outgoing, crossfadeMs) : undefined,
      seconds: fade,
      sync,
      earliest
    })
  }

  /** The layer that gives a music its key and its beat: the first one that is heard, or the first one. */
  private mainStem(clock: StemClock, isReady = (loop: Loop) => loop.read !== null): Loop | undefined {
    const layers = [...this.loops.values()].filter((loop) => loop.stems === clock && isReady(loop))
    return layers.find(isHeard) ?? layers[0]
  }

  /** One change for all the layers that come in together. Returns the time of their first sample. */
  private planStems(clock: StemClock, earliest: number): number {
    const now = AudioEngine.currentTime
    const main = this.mainStem(clock, () => true)
    const layers = [...this.loops.values()].filter((loop) => loop.stems === clock)
    const replaced = [...new Set(layers.flatMap((loop) => this.replacedBy(loop)))]
    const plan = main ? this.planChange(main, main.options, earliest, replaced) : null
    const at = now + Math.max(earliest, plan?.wait ?? 0)
    // A layer never changes its speed, for all of them to stay in step
    if (plan) this.stemChanges.set(clock, { at, plan: { ...plan, speedRatio: 1 } })
    return at
  }

  /**
   * From one music to another. The ramps are set ahead on the audio clock, and the old one only counts as
   * stopped when the new one is heard: until then, giving the new one up leaves everything as it was.
   */
  private async changeMusic(loop: Loop, plan: TransitionPlan, { after, onHeard }: LaunchOptions): Promise<boolean> {
    const { startedAt } = loop
    const { seconds } = plan
    const replaced = this.replacedBy(loop, after)
    const outgoing = replaced.filter((other) => other.read && !other.waiting)
    for (const other of replaced) if (!outgoing.includes(other)) this.endLoop(other)
    // Whoever heard that may have stopped this one
    if (this.loops.get(loop.asset.id) !== loop) return false
    if (loop.replaces && !outgoing.includes(loop.replaces)) {
      this.retireLoop(loop.replaces)
      loop.replaces = undefined
    }
    const { rise, ...sweeps } = BRIDGE_SHAPES[plan.bridge]
    const veil = (one: Loop, sweep: Sweep | null) => {
      if (!sweep) return
      // One that was still opening closes from where it is
      const from = Math.min(sweep.from, one.veil.frequency.value)
      sweepTo(one.veil.frequency, reachable(from), reachable(sweep.to), startedAt + sweep.start * seconds, (sweep.end - sweep.start) * seconds)
    }

    for (const other of outgoing) {
      other.isLeaving = true
      clearTimeout(other.settling)
      // Its own fade would come on top of this one, unless it is already heard
      const { end, fadeOut } = fadeOutAt(other.asset, other.voice, other.endsAt)
      if (fadeOut > 0 && end !== Infinity && end - fadeOut > AudioEngine.currentTime) {
        other.chain.setFades({ start: other.startedAt, end: Infinity, fadeIn: other.fadeIn, fadeOut: 0 })
      }
      rampEqualPowerOut(other.fade.gain, other.fade.gain.value, startedAt, seconds)
      veil(other, sweeps.outgoing)
    }
    // The change is its fade
    loop.fadeIn = 0
    this.scheduleFades(loop)
    rampEqualPowerIn(loop.fade.gain, 1, startedAt + rise * seconds, (1 - rise) * seconds)
    // Nothing of it is heard yet
    if (sweeps.incoming) loop.veil.frequency.value = reachable(sweeps.incoming.from)
    veil(loop, sweeps.incoming)
    // Only a sound in memory can change its speed while it plays
    if (plan.speedRatio !== 1 && loop.read?.setSpeed) {
      loop.speed *= plan.speedRatio
      loop.read.setSpeed(loop.speed)
    }

    const wait = startedAt - AudioEngine.currentTime
    if (wait > 0) {
      const isOn = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(true), wait * 1000)
        loop.waiting = {
          outgoing,
          stop: () => {
            clearTimeout(timer)
            resolve(false)
          }
        }
      })
      if (!isOn || this.loops.get(loop.asset.id) !== loop) return false
      loop.waiting = null
    }
    loop.leftovers = outgoing.flatMap((other) => [other, ...other.leftovers.filter((one) => this.retiring.has(one))])
    onHeard?.()
    for (const other of outgoing) {
      if (this.loops.get(other.asset.id) === other) this.loops.delete(other.asset.id)
      else if (loop.replaces !== other) continue // It is already over
      this.retireAt(other, startedAt + seconds)
      tellStopped(other)
    }
    // Whoever heard that may have stopped this one
    if (this.loops.get(loop.asset.id) !== loop) return false
    loop.replaces = undefined
    this.settle(loop, startedAt + seconds - AudioEngine.currentTime, plan.glideSeconds)
    this.watchEnd(loop)
    this.notify()
    return true
  }

  /** The new music was given up before it was heard. */
  private comeBack(loop: Loop): void {
    if (!loop.isLeaving || this.loops.get(loop.asset.id) !== loop) return
    loop.isLeaving = false
    rampTo(loop.fade.gain, 1, COME_BACK)
    this.scheduleFades(loop)
    glideTo(loop.veil.frequency, AudioEngine.ctx.sampleRate / 2, COME_BACK)
    this.settle(loop, COME_BACK, 0)
    this.watchEnd(loop)
    const { changed } = loop
    loop.changed = undefined
    if (changed) this.relaunch(loop, changed.asset, changed.keepsPlace ? loop.read?.() : undefined)
  }

  /** After a change: the filter is transparent, and the music has its own speed. */
  private settle(loop: Loop, seconds: number, glideSeconds: number): void {
    clearTimeout(loop.settling)
    loop.settling = setTimeout(() => {
      const speed = speedOf(loop.asset, loop.draw)
      if (loop.speed === speed || !loop.read?.setSpeed) return
      loop.speed = speed
      loop.read.setSpeed(speed, glideSeconds || undefined)
    }, (seconds + SETTLED) * 1000)
  }

  /** Tells the playlist in time for the next track to open. Called again when the end moves. */
  private watchEnd(loop: Loop): void {
    clearTimeout(loop.approachTimer)
    const { approach, endsAt } = loop
    // One that waits for its beat has nothing to hand over yet
    if (!approach || endsAt === Infinity || loop.waiting) return
    const seconds = endsAt - AudioEngine.currentTime - leadOf(loop, approach.crossfadeMs) - OPEN_AHEAD
    loop.approachTimer = setTimeout(() => {
      if (this.loops.get(loop.asset.id) !== loop || loop.isLeaving) return
      loop.approach = null
      approach.tell()
    }, Math.max(0, seconds) * 1000)
  }

  /** Only a track has an end to fade before. A loop fades out when it is stopped. */
  private scheduleFades({ chain, voice, asset, startedAt, endsAt, fadeIn, isLeaving }: Loop): void {
    if (isLeaving) return
    chain.setFades({ start: startedAt, fadeIn, ...fadeOutAt(asset, voice, endsAt) })
  }

  private endLoop(loop: Loop, seconds = quickFadeOf(loop), isEqualPower = false): void {
    this.loops.delete(loop.asset.id)
    this.retireLoop(loop, seconds, isEqualPower)
    // The music that leaves goes on while another layer comes in over it
    const leftovers = [...this.loops.values()].some((other) => isSameMusic(loop, other)) ? [] : loop.leftovers
    for (const other of [loop.replaces, ...leftovers]) if (other) this.retireLoop(other, seconds, isEqualPower)
    tellStopped(loop)
    this.notify()
  }

  private hurryRetiring(id?: number, seconds?: number): void {
    for (const loop of this.retiring) if (id === undefined || loop.asset.id === id) this.retireLoop(loop, seconds)
  }

  private retireLoop(loop: Loop, seconds = quickFadeOf(loop), isEqualPower = false): void {
    const now = AudioEngine.currentTime
    if (now + seconds >= loop.goneAt) return
    const { waiting } = loop
    loop.waiting = null
    waiting?.stop()
    if (isEqualPower) rampEqualPowerOut(loop.fade.gain, loop.fade.gain.value, now, seconds)
    else rampTo(loop.fade.gain, 0, seconds)
    this.retireAt(loop, now + seconds)
    // Unless another layer still comes in over it
    const isExpected = (other: Loop) => [...this.loops.values()].some((one) => one !== loop && one.waiting?.outgoing.includes(other))
    waiting?.outgoing.forEach((other) => {
      if (!isExpected(other)) this.comeBack(other)
    })
  }

  /** Its fade is already set, and is over at `time`. */
  private retireAt(loop: Loop, time: number): void {
    loop.goneAt = time
    clearTimeout(loop.disposal)
    clearTimeout(loop.settling)
    this.retiring.add(loop)
    loop.disposal = setTimeout(() => this.disposeLoop(loop), (time - AudioEngine.currentTime) * 1000 + 100)
  }

  /** The file ended, and its echo did not. */
  private ringOut(loop: Loop, seconds: number): void {
    loop.goneAt = AudioEngine.currentTime + seconds
    this.retiring.add(loop)
    loop.disposal = setTimeout(() => this.disposeLoop(loop), seconds * 1000 + 100)
  }

  private disposeLoop(loop: Loop): void {
    for (const timer of [loop.disposal, loop.settling, loop.approachTimer, loop.endless]) clearTimeout(timer)
    this.retiring.delete(loop)
    loop.abort.abort()
    const disconnect = () => {
      loop.chain.disconnect()
      loop.fade.disconnect()
      loop.veil.disconnect()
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

/** Once, however many times it is stopped. */
function tellStopped(loop: Loop): void {
  const { onDone } = loop
  loop.onDone = undefined
  onDone?.('stopped')
}

/** Never more than half of the track, for a short one to be heard. */
const leadOf = ({ asset, speed, startedAt, endsAt }: Loop, crossfadeMs: number) =>
  Math.min(leadSeconds(asset, crossfadeMs, speed), (endsAt - startedAt) / 2)
/** A filter cannot go over half the sample rate. */
const reachable = (hz: number) => (hz >= OPEN_HZ ? AudioEngine.ctx.sampleRate / 2 : Math.min(hz, AudioEngine.ctx.sampleRate / 2))
/** Two layers of one music. */
const isSameMusic = (one: Loop, other: Loop) => one.stems !== null && one.stems === other.stems
const isHeard = ({ stems, gain }: Loop) => stems === null || gain > 0
const isPlaying = ({ isStopping, isOver }: OneShot) => !isStopping && !isOver
const isDucking = (oneShot: OneShot) =>
  oneShot.asset.duck_ambient === 1 && isPlaying(oneShot) && (oneShot.asset.type !== 'sfx' || Submix.isHeard('sfx'))
/** When nothing of it is heard anymore. */
const goneAt = ({ stopsAt, endsAt, asset, voice }: OneShot) => Math.min(stopsAt, endsAt + echoOf(asset, voice))
const quickFadeOf = ({ asset }: Loop) => Math.min(FADE_OUT, fadeOr(asset.fade_out_ms, FADE_OUT))

function fadeShot({ chain, voice, asset, startsAt, endsAt }: OneShot): void {
  chain.setFades({ start: startsAt, fadeIn: asset.fade_in_ms / 1000, ...fadeOutAt(asset, voice, endsAt) })
}

export const AssetPlayer = AssetPlayerClass.getInstance()
