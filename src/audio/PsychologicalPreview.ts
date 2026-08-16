import { AssetPlayer } from './AssetPlayer'
import { AudioEngine } from './AudioEngine'
import { BoutMix } from './BoutMix'
import { NativeSoundPreview } from './NativeSoundPreview'
import { startOldRecord } from './sounds'
import type { SoundHandle } from './sounds'
import { playSting, playStinger } from './sting'
import { StingerPools } from './StingerPools'
import type { BoutKind } from '../shared/types/sanity.types'

export type PsychologicalPreviewTarget =
  /** The deformation, over what is playing or over an old record, and one sting. */
  | { type: 'bout'; kind: BoutKind }
  /** One file of a pool. */
  | { type: 'stinger'; id: number }

const PREVIEW_SECONDS = 10
/** The music is heard changing before the sting. */
const STING_AFTER_SECONDS = 1.5
const STOP_SECONDS = 0.3

/** PsychologicalPreview — lets the Keeper hear a bout or one file of a pool, outside the session. */
class PsychologicalPreviewClass {
  private static instance: PsychologicalPreviewClass
  private current: PsychologicalPreviewTarget | null = null
  private sounds: SoundHandle[] = []
  private timers: ReturnType<typeof setTimeout>[] = []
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

  /** A file that cannot be read ends the preview, and is in `StingerPools.getProblems`. */
  async play(target: PsychologicalPreviewTarget): Promise<void> {
    this.stop()
    NativeSoundPreview.stop()
    const { turn } = this
    // At once: a file may take a moment to be read, and the same button stops it
    this.set(target)
    await AudioEngine.resume()
    if (turn !== this.turn) return
    if (target.type === 'bout') {
      this.playBout(target.kind)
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
    BoutMix.release('preview', STOP_SECONDS)
    if (this.current) this.set(null)
  }

  private playBout(kind: BoutKind): void {
    if (AssetPlayer.getPlayingIds().size === 0) this.sounds.push(startOldRecord(AudioEngine.ctx, AudioEngine.bus.ambientBus))
    BoutMix.hold('preview', kind, STING_AFTER_SECONDS / 2)
    this.timers = [
      setTimeout(() => {
        const sting = playSting(kind, AudioEngine.bus.madnessBus, {
          seconds: PREVIEW_SECONDS - STING_AFTER_SECONDS, evenIfOff: true, onEnded: () => {}
        })
        if (sting) this.sounds.push(sting)
      }, STING_AFTER_SECONDS * 1000),
      setTimeout(() => this.stop(), PREVIEW_SECONDS * 1000)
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
