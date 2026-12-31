import { AssetPlayer } from './AssetPlayer'
import { AssetPreview } from './AssetPreview'
import { AudioEngine } from './AudioEngine'
import { BoutMix } from './BoutMix'
import { BoutMusic, trackVolume } from './BoutMusic'
import { MusicWobble } from './MusicWobble'
import { NativeSoundPreview } from './NativeSoundPreview'
import { SanityDistortion } from './SanityDistortion'
import { wobbleOf } from './ShockSounds'
import { startOldRecord } from './sounds'
import type { SoundHandle } from './sounds'
import { playSting, playStinger } from './sting'
import { StingerPools } from './StingerPools'
import type { BoutMoment, BoutTrack, ShockKind } from '../shared/psychological'
import type { SanityThreshold } from '../shared/types/audio.types'
import type { Asset } from '../shared/types/investigation.types'
import type { BoutKind } from '../shared/types/sanity.types'

export type PsychologicalPreviewTarget =
  /** The deformation of the music, the opening and one of the sounds that follow it. */
  | { type: 'bout'; kind: BoutKind }
  /** One sting, and the music that loses its footing. */
  | { type: 'shock'; kind: ShockKind }
  /** What the Sanity of the group does to the music, with its whispers. */
  | { type: 'threshold'; threshold: Exclude<SanityThreshold, 'normal'> }
  /** One music of a bout, alone and until it is stopped. */
  | { type: 'track'; id: number; track: BoutTrack; asset: Asset }
  /** One file of a pool. */
  | { type: 'stinger'; id: number }

const PREVIEW_SECONDS = 10
/** An opening, and what comes after it. */
const BOUT_SECONDS = 18
const OPENING_SECONDS = 8
/** Between the two. */
const AFTER_SECONDS = 1
/** The skips and the whispers only come now and then. */
const THRESHOLD_SECONDS = 20
/** The music is heard changing before the sting. */
const STING_AFTER_SECONDS = 1.5
const STOP_SECONDS = 0.3

/**
 * PsychologicalPreview — lets the Keeper hear what the losses of Sanity do to the sound, outside the
 * session and through the same effects. They act on a track of the library, on what is playing or, in
 * silence, on an old record.
 */
class PsychologicalPreviewClass {
  private static instance: PsychologicalPreviewClass
  private current: PsychologicalPreviewTarget | null = null
  private sounds: SoundHandle[] = []
  private timers: ReturnType<typeof setTimeout>[] = []
  /** A track of the library plays, or is being read, for this preview. */
  private hasTrack = false
  private isDistorting = false
  /** Changes when what is about to play is no longer wanted. */
  private turn = 0
  private readonly listeners = new Set<() => void>()

  private constructor() {
    AssetPlayer.onStopAll(() => this.stop())
    NativeSoundPreview.subscribe(() => {
      if (NativeSoundPreview.getPlaying()) this.stop()
    })
  }

  static getInstance(): PsychologicalPreviewClass {
    if (!PsychologicalPreviewClass.instance) {
      PsychologicalPreviewClass.instance = new PsychologicalPreviewClass()
    }
    return PsychologicalPreviewClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** The same object until it changes. */
  getPlaying = (): PsychologicalPreviewTarget | null => this.current

  /**
   * A sting that cannot be read ends the preview, and is in `StingerPools.getProblems`. Rejects when the track
   * cannot be read. One file of a pool is always heard alone.
   */
  async play(target: PsychologicalPreviewTarget, track: Asset | null = null): Promise<void> {
    this.stop()
    NativeSoundPreview.stop()
    const { turn } = this
    // At once: a file may take a moment to be read, and the same button stops it
    this.set(target)
    await AudioEngine.resume()
    if (turn !== this.turn) return
    if (target.type === 'track') {
      const { asset } = target
      await this.startTrack({ ...asset, volume: trackVolume(target) }, turn)
      return
    }
    if (target.type !== 'stinger') {
      // The music of the bout takes the place of any other
      if (target.type === 'bout' && BoutMusic.has(target.kind)) return this.deform(target)
      if (track && !(await this.startTrack(track, turn))) return
      if (!track && AssetPlayer.getPlayingIds().size === 0) this.sounds.push(startOldRecord(AudioEngine.ctx, AudioEngine.bus.ambientBus))
      this.deform(target)
      return
    }
    try {
      const file = await StingerPools.open(target.id)
      if (turn === this.turn) this.sounds = [playStinger(file, AudioEngine.bus.madnessBus, () => this.finish(turn))]
    } catch {
      this.finish(turn)
    }
  }

  stop(): void {
    this.turn++
    this.timers.splice(0).forEach(clearTimeout)
    this.sounds.splice(0).forEach((sound) => sound.stop(STOP_SECONDS))
    if (this.hasTrack) AssetPreview.stop()
    this.hasTrack = false
    BoutMix.release('preview', STOP_SECONDS)
    BoutMusic.release('preview', STOP_SECONDS, STOP_SECONDS)
    if (this.current?.type === 'shock') MusicWobble.stop(STOP_SECONDS)
    if (this.isDistorting) SanityDistortion.suspend(STOP_SECONDS)
    this.isDistorting = false
    if (this.current) this.set(null)
  }

  /** False when the preview was stopped while the track was read. */
  private async startTrack(track: Asset, turn: number): Promise<boolean> {
    this.hasTrack = true
    try {
      // A slow start would leave nothing to deform
      await AssetPreview.play({ ...track, fade_in_ms: 0 })
    } catch (error) {
      if (turn !== this.turn) return false
      this.stop()
      throw error
    }
    return turn === this.turn
  }

  private deform(target: Exclude<PsychologicalPreviewTarget, { type: 'stinger' | 'track' }>): void {
    if (target.type === 'threshold') {
      this.isDistorting = true
      SanityDistortion.applyThreshold(target.threshold)
      this.timers = [setTimeout(() => this.stop(), THRESHOLD_SECONDS * 1000)]
      return
    }
    const { type, kind } = target
    if (type === 'bout') {
      this.playBout(kind)
      return
    }
    this.timers = [
      setTimeout(() => {
        const sting = playSting(kind, AudioEngine.bus.madnessBus, {
          seconds: PREVIEW_SECONDS - STING_AFTER_SECONDS, evenIfOff: true, onEnded: () => {}
        })
        if (sting) this.sounds.push(sting)
        const { seconds, strength } = wobbleOf({ kind, amount: 1 })
        MusicWobble.start(seconds, strength)
      }, STING_AFTER_SECONDS * 1000),
      setTimeout(() => this.stop(), PREVIEW_SECONDS * 1000)
    ]
  }

  private playBout(kind: BoutKind): void {
    BoutMix.hold('preview', kind, STING_AFTER_SECONDS / 2)
    BoutMusic.hold('preview', kind)
    const play = (moment: BoutMoment, seconds: number, onEnded: () => void) => {
      const sting = playSting(kind, AudioEngine.bus.madnessBus, { seconds, moment, evenIfOff: true, onEnded })
      if (sting) this.sounds.push(sting)
      else onEnded()
    }
    const { turn } = this
    const follow = () => {
      if (turn !== this.turn) return
      this.timers.push(setTimeout(() => play('after', OPENING_SECONDS, () => {}), AFTER_SECONDS * 1000))
    }
    this.timers = [
      setTimeout(() => play('opening', OPENING_SECONDS, follow), STING_AFTER_SECONDS * 1000),
      setTimeout(() => this.stop(), BOUT_SECONDS * 1000)
    ]
  }

  private finish(turn: number): void {
    if (turn !== this.turn) return
    this.sounds = []
    this.set(null)
  }

  private set(current: PsychologicalPreviewTarget | null): void {
    this.current = current
    this.listeners.forEach((listener) => listener())
  }
}

export const PsychologicalPreview = PsychologicalPreviewClass.getInstance()
