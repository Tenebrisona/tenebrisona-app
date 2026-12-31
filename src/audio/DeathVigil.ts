import { AssetPlayer } from './AssetPlayer'
import { AudioEngine } from './AudioEngine'
import { BusGate } from './BusGate'
import { rampTo } from './ramp'
import { startHeartbeat } from './sounds'
import type { HeartbeatHandle } from './sounds'
import { CUT_SECONDS } from './sting'
import { heartOf } from '../state/vital-rules'

export interface VigilState {
  /** Rounds that each one held, by id. Only who is at the table. */
  dying: ReadonlyMap<number, number>
  dead: ReadonlySet<number>
}

/** The music steps back for the heart, and is still there. */
const HUSH = 0.25
/** After the last beat, before anything sounds again. */
const SILENCE_MS = 3500
const RETURN_SECONDS = 7

/**
 * DeathVigil — somebody is dying: one heart for the table, slower and weaker at each round
 * that they hold. It stops in the middle of a beat with a death, and the room with it.
 *
 * "Parar tudo" silences the ones who are dying at that moment, until another falls.
 */
class DeathVigilClass {
  private static instance: DeathVigilClass
  private readonly music = new BusGate(['ambientBus', 'sfxBus'])
  private heart: { sound: HeartbeatHandle; level: GainNode; held: number } | null = null
  private silence: ReturnType<typeof setTimeout> | null = null
  private last: VigilState = { dying: new Map(), dead: new Set() }
  private silenced: ReadonlySet<number> = new Set()
  private isHeld = false
  private readonly listeners = new Set<() => void>()

  private constructor() {
    AssetPlayer.onStopAll(() => {
      this.silenced = new Set(this.last.dying.keys())
      this.endSilence()
      this.follow(0.5, CUT_SECONDS)
    })
  }

  static getInstance(): DeathVigilClass {
    if (!DeathVigilClass.instance) {
      DeathVigilClass.instance = new DeathVigilClass()
    }
    return DeathVigilClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  isPlaying = (): boolean => this.heart !== null

  apply(state: VigilState, isVacuum: boolean): void {
    const { last } = this
    const hasDied = [...last.dying.keys()].some((id) => !state.dying.has(id) && state.dead.has(id) && !this.silenced.has(id))
    this.last = state
    this.silenced = new Set([...this.silenced].filter((id) => state.dying.has(id)))
    this.isHeld = isVacuum
    if (isVacuum) {
      this.endSilence()
      this.follow(0.5, CUT_SECONDS)
    } else if (hasDied) this.fallSilent()
    else if (this.silence === null) this.follow(3, 2)
  }

  suspend(): void {
    this.endSilence()
    this.last = { dying: new Map(), dead: new Set() }
    this.silenced = new Set()
    this.isHeld = false
    this.follow(0.5, 0.3)
  }

  /** The one who held the most is the closest to the end. */
  private heldByCritical(): number | null {
    if (this.isHeld) return null
    const held = [...this.last.dying].flatMap(([id, rounds]) => (this.silenced.has(id) ? [] : [rounds]))
    return held.length > 0 ? Math.max(...held) : null
  }

  private follow(returnSeconds: number, fadeSeconds: number): void {
    const held = this.heldByCritical()
    if (held === null) {
      if (this.heart) {
        this.stopHeart(fadeSeconds)
        this.music.to(1, returnSeconds)
      }
      return
    }
    const { bpm, strength } = heartOf(held)
    if (!this.heart) {
      const level = AudioEngine.ctx.createGain()
      level.gain.value = strength
      level.connect(AudioEngine.bus.madnessBus)
      this.heart = { sound: startHeartbeat(AudioEngine.ctx, level, { bpm, breath: true, breathLevel: 0.5 }), level, held }
      this.music.to(HUSH, 0.6)
      this.notify()
      return
    }
    if (held === this.heart.held) return
    const isWeaker = held > this.heart.held
    this.heart.held = held
    this.heart.sound.setRate(bpm, 2)
    // One strong beat says that they held, and then it is weaker than before
    if (isWeaker) this.heart.level.gain.value = Math.min(1.25, strength + 0.45)
    rampTo(this.heart.level.gain, strength, 2.5)
  }

  private fallSilent(): void {
    this.endSilence()
    this.stopHeart(CUT_SECONDS)
    this.music.to(0, CUT_SECONDS)
    this.silence = setTimeout(() => {
      this.silence = null
      // Somebody else may be dying
      if (this.heldByCritical() !== null) this.follow(0, 0)
      else this.music.to(1, RETURN_SECONDS)
    }, SILENCE_MS)
  }

  private endSilence(): void {
    if (this.silence === null) return
    clearTimeout(this.silence)
    this.silence = null
    this.music.to(1, 0.5)
  }

  private stopHeart(seconds: number): void {
    if (!this.heart) return
    const { sound, level } = this.heart
    this.heart = null
    sound.stop(seconds)
    setTimeout(() => level.disconnect(), seconds * 1000 + 500)
    this.notify()
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener())
  }
}

export const DeathVigil = DeathVigilClass.getInstance()
