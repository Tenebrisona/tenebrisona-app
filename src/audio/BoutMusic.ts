import { AssetChain, fadeOr, NO_DRAW, placed, speedOf } from './asset-chain'
import { startSource } from './AssetSource'
import type { ReadPosition } from './AssetSource'
import { AudioEngine } from './AudioEngine'
import { BoutMix } from './BoutMix'
import { fileKey } from './NativeSounds'
import { rampTo } from './ramp'
import { earsReady } from './spatial-dsp'
import { StingerPools } from './StingerPools'
import type { PlayableTrack } from './StingerPools'
import { Submix } from './Submix'
import type { BoutKind } from '../shared/types/sanity.types'
import type { Asset } from '../shared/types/investigation.types'

/** Under the blow that opens the bout. */
const ENTER_SECONDS = 2
/** The soundtrack is gone before the music comes out of what the bout does to it. */
const COVER_SECONDS = 0.8
const CLEAR_SECONDS = 0.5
/** From the music of one bout to the one of another. */
const CHANGE_SECONDS = 1.5
const FOLLOW_SECONDS = 0.05

type HolderId = number | 'preview'

interface Holder {
  kind: BoutKind
  /** Null when the bout has no music, or when the Keeper stopped it. */
  trackId: number | null
  /** Where its music was, in seconds of the file, when another bout took its place. */
  from?: number
}

interface Playing {
  holderId: HolderId
  track: PlayableTrack
  abort: AbortController
  volume: GainNode
  chain: AssetChain
  fade: GainNode
  /** Null until it is heard. */
  read: ReadPosition | null
}

export interface BoutMusicPlayback {
  kind: BoutKind
  asset: Asset
}

/** The volume of the track over the one that its file has in the library. */
export const trackVolume = ({ track, asset }: PlayableTrack) => track.volume * asset.volume

/**
 * BoutMusic — the music that the Keeper chose for a bout, which loops for as long as it lasts, in the place of the
 * soundtrack. What was playing goes on in silence, and is heard again where it is when the bout ends.
 *
 * With several bouts, the newest one that has a music is heard, and the older one goes on from where it was. A
 * file that cannot be played gives its place to another of the same bout or, without one, to the soundtrack.
 */
class BoutMusicClass {
  private static instance: BoutMusicClass
  /** By investigator, or by 'preview', oldest first. */
  private readonly holders = new Map<HolderId, Holder>()
  private playing: Playing | null = null
  private readonly lastDrawn = new Map<BoutKind, number>()
  /** By `fileKey`, so that another file has another chance. */
  private readonly failed = new Set<string>()
  private isCovering = false
  private clearing: ReturnType<typeof setTimeout> | undefined
  private playback: BoutMusicPlayback | null = null
  private readonly listeners = new Set<() => void>()

  private constructor() {
    StingerPools.onChange(() => this.follow())
  }

  static getInstance(): BoutMusicClass {
    if (!BoutMusicClass.instance) {
      BoutMusicClass.instance = new BoutMusicClass()
    }
    return BoutMusicClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** The one that is heard. The same object until it changes. */
  getPlaying = (): BoutMusicPlayback | null => this.playback

  /** Whether this bout has a music that can be played. */
  has(kind: BoutKind): boolean {
    return this.playable(kind).length > 0
  }

  hold(holderId: HolderId, kind: BoutKind): void {
    // The newest goes to the end
    this.holders.delete(holderId)
    this.holders.set(holderId, { kind, trackId: this.draw(kind) })
    this.refresh(CHANGE_SECONDS, CHANGE_SECONDS)
  }

  /** The music leaves in `fadeSeconds`, and the soundtrack comes back in `returnSeconds`. */
  release(holderId: HolderId, fadeSeconds: number, returnSeconds: number): void {
    if (this.holders.delete(holderId)) this.refresh(fadeSeconds, returnSeconds)
  }

  /** The Keeper wants the soundtrack back in the bouts of this moment. The next one has its music. */
  stop(): void {
    for (const holder of this.holders.values()) holder.trackId = null
    this.refresh(CHANGE_SECONDS, CHANGE_SECONDS)
  }

  private playable(kind: BoutKind): PlayableTrack[] {
    return StingerPools.tracksOf(kind).filter(({ asset }) => !this.failed.has(fileKey(asset)))
  }

  /** Any of them, but not the last one again. */
  private draw(kind: BoutKind): number | null {
    const all = this.playable(kind)
    const others = all.filter(({ track }) => track.id !== this.lastDrawn.get(kind))
    const from = others.length > 0 ? others : all
    const drawn = from[Math.min(from.length - 1, Math.floor(StingerPools.random() * from.length))]?.track.id ?? null
    if (drawn !== null) this.lastDrawn.set(kind, drawn)
    return drawn
  }

  /** What is heard follows the volume and the sound of the file, and a track that left gives its place to another. */
  private follow(): void {
    for (const holder of this.holders.values()) {
      if (holder.trackId === null || this.playable(holder.kind).some(({ track }) => track.id === holder.trackId)) continue
      Object.assign(holder, { trackId: this.draw(holder.kind), from: undefined })
    }
    const { playing } = this
    const track = playing && StingerPools.tracksOf(playing.track.track.kind).find(({ track }) => track.id === playing.track.track.id)
    if (playing && track) {
      playing.track = track
      rampTo(playing.volume.gain, trackVolume(track), FOLLOW_SECONDS)
      playing.chain.update(placed(track.asset, NO_DRAW))
    }
    this.refresh(CHANGE_SECONDS, CHANGE_SECONDS)
  }

  private refresh(fadeSeconds: number, returnSeconds: number): void {
    const [holderId, holder] = [...this.holders].filter(([, { trackId }]) => trackId !== null).at(-1) ?? []
    const { playing } = this
    if (playing && playing.track.track.id === holder?.trackId) {
      playing.holderId = holderId!
      return
    }
    if (playing) {
      const old = this.holders.get(playing.holderId)
      if (old?.trackId === playing.track.track.id) old.from = playing.read?.()
      this.playing = null
      this.retire(playing, fadeSeconds)
    }
    const track = holder && this.playable(holder.kind).find(({ track }) => track.id === holder.trackId)
    if (track) void this.start(holderId!, track, holder.from)
    else this.uncover(returnSeconds)
    this.tell()
  }

  private async start(holderId: HolderId, track: PlayableTrack, from?: number): Promise<void> {
    const { ctx } = AudioEngine
    // An ambience and a music play the same here, also when the Keeper changed the type of the file later
    const asset: Asset = { ...track.asset, type: track.asset.type === 'ambience' ? 'ambience' : 'music' }
    const volume = new GainNode(ctx, { gain: trackVolume(track) })
    const fade = new GainNode(ctx, { gain: 0 })
    const chain = new AssetChain(volume, fade, placed(asset, NO_DRAW), { isLoop: true })
    fade.connect(Submix.boutInput)
    const playing: Playing = { holderId, track, abort: new AbortController(), volume, chain, fade, read: null }
    this.playing = playing
    const { signal } = playing.abort
    try {
      await AudioEngine.resume()
      if (asset.spatial_path !== 'off') await earsReady()
      signal.throwIfAborted()
      playing.read = await startSource(asset, volume, { signal, from, speed: speedOf(asset, NO_DRAW), onError: () => this.fail(playing, new Error('The file broke')) })
    } catch (error) {
      this.fail(playing, error)
      return
    }
    // Stopped while it loaded
    if (this.playing !== playing) return
    rampTo(fade.gain, 1, fadeOr(asset.fade_in_ms, ENTER_SECONDS))
    this.cover()
    this.tell()
  }

  private fail(playing: Playing, error: unknown): void {
    // Stopped while it loaded
    if (this.playing !== playing) return
    const { asset } = playing.track
    console.warn(`[BoutMusic] asset ${asset.id} cannot be used`, error)
    this.failed.add(fileKey(asset))
    this.follow()
  }

  private cover(): void {
    if (this.isCovering) return
    this.isCovering = true
    Submix.cover(true, COVER_SECONDS)
    this.clearing = setTimeout(() => BoutMix.setCovered(true, CLEAR_SECONDS), COVER_SECONDS * 1000)
  }

  private uncover(seconds: number): void {
    if (!this.isCovering) return
    this.isCovering = false
    clearTimeout(this.clearing)
    Submix.cover(false, seconds)
    BoutMix.setCovered(false, seconds)
  }

  private retire({ abort, chain, fade, read }: Playing, seconds: number): void {
    // Not heard yet
    if (!read) abort.abort()
    rampTo(fade.gain, 0, seconds)
    setTimeout(() => {
      abort.abort()
      chain.disconnect()
      fade.disconnect()
    }, seconds * 1000 + 50)
  }

  private tell(): void {
    const track = this.playing?.read ? this.playing.track : null
    if (this.playback?.asset === track?.asset && this.playback?.kind === track?.track.kind) return
    this.playback = track && { kind: track.track.kind, asset: track.asset }
    this.listeners.forEach((listener) => listener())
  }
}

export const BoutMusic = BoutMusicClass.getInstance()
