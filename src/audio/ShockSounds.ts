import { AssetPlayer } from './AssetPlayer'
import { AudioEngine } from './AudioEngine'
import { MusicWobble } from './MusicWobble'
import { NativeSounds } from './NativeSounds'
import type { SoundHandle } from './sounds'
import { CUT_SECONDS, playSting } from './sting'
import { SHOCK_SLOTS } from '../shared/psychological'
import type { ShockKind } from '../shared/psychological'
import type { Shock } from '../state/shock-rules'

/** Longer than the two sounds of the app, for a file in their slots. */
const SHOCK_SECONDS = 10
/** Two people may lose Sanity to the same horror. */
const MAX_SOUNDING = 2
const STRENGTH: Record<ShockKind, number> = { loss_minor: 0.4, loss_major: 1 }
/** Twice the time of the slot, from 11 points on. */
const MAX_STRETCH = 2
const MAX_WOBBLE_SECONDS = 12

/** How long and how much the music loses its footing. */
export function wobbleOf({ kind, amount }: Shock): { seconds: number; strength: number } {
  const seconds = NativeSounds.param(SHOCK_SLOTS[kind], 'wobble_seconds') * Math.min(MAX_STRETCH, 1 + (amount - 1) / 10)
  return { seconds: Math.min(MAX_WOBBLE_SECONDS, seconds), strength: STRENGTH[kind] }
}

/**
 * ShockSounds — a loss of Sanity: a sound, a music that loses its footing and, while
 * somebody waits for a decision of the Keeper, a tension that does not resolve.
 *
 * "Parar tudo" cuts the shock, and the tension of whoever waits at that moment.
 */
class ShockSoundsClass {
  private static instance: ShockSoundsClass
  /** Oldest first. */
  private shocks: SoundHandle[] = []
  private tension: SoundHandle | null = null
  private waiting: ReadonlySet<number> = new Set()
  /** Whose tension the Keeper stopped. */
  private silenced: ReadonlySet<number> = new Set()

  private constructor() {
    AssetPlayer.onStopAll(() => {
      this.cut()
      this.silenced = this.waiting
      this.follow(CUT_SECONDS)
    })
  }

  static getInstance(): ShockSoundsClass {
    if (!ShockSoundsClass.instance) {
      ShockSoundsClass.instance = new ShockSoundsClass()
    }
    return ShockSoundsClass.instance
  }

  strike(shock: Shock): void {
    for (const oldest of this.shocks.splice(0, this.shocks.length - MAX_SOUNDING + 1)) oldest.stop(0.3)
    const sound = playSting(shock.kind, AudioEngine.bus.madnessBus, {
      seconds: SHOCK_SECONDS,
      onEnded: () => {
        this.shocks = this.shocks.filter((other) => other !== sound)
      }
    })
    // Turned off, and without a file: nothing happens to the music either
    if (!sound) return
    this.shocks.push(sound)
    const { seconds, strength } = wobbleOf(shock)
    MusicWobble.start(seconds, strength)
  }

  /** Takes the shock back, with nothing left of it. The tension only depends on who waits. */
  cut(): void {
    this.shocks.splice(0).forEach((shock) => shock.stop(CUT_SECONDS))
    MusicWobble.stop(CUT_SECONDS)
  }

  /** The tension plays while someone is in `ids`. */
  wait(ids: ReadonlySet<number>, isCut = false): void {
    this.waiting = ids
    // Who decided and waits again has a new tension
    this.silenced = new Set([...this.silenced].filter((id) => ids.has(id)))
    this.follow(isCut ? CUT_SECONDS : 1.5)
  }

  suspend(): void {
    this.shocks.splice(0).forEach((shock) => shock.stop(0.3))
    MusicWobble.stop(0.3)
    this.waiting = this.silenced = new Set()
    this.follow(0.3)
  }

  private follow(fadeSeconds: number): void {
    const isTense = [...this.waiting].some((id) => !this.silenced.has(id))
    if (isTense === (this.tension !== null)) return
    this.tension?.stop(fadeSeconds)
    this.tension = isTense ? NativeSounds.start('psych.loss_tension', AudioEngine.bus.madnessBus) : null
  }
}

export const ShockSounds = ShockSoundsClass.getInstance()
