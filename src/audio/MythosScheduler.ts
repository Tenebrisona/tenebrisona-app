import { AudioEngine } from './AudioEngine'
import type { MythosLevel } from '../shared/types/audio.types'

const ECO_FADE_TIME = 75 // seconds for eco do Mito (level drop fade)
const LAYER_LEVELS: Record<MythosLevel, number> = { 1: 0, 2: 0.6, 3: 1 }
const VACUUM_RESIDUAL = 0.03 // near-silent hum level during drop-to-silence

/**
 * MythosScheduler — manages the 3-level Mythos Meter tension escalation.
 *
 * Level 1: Investigative ambient — normal playback
 * Level 2: + continuous low drone
 * Level 3: + oppressive heartbeat layer
 *
 * The layers play through layerGain, so the level never changes the volume of
 * the Keeper's own effects.
 *
 * Drop-to-Silence (Vacuum): instant cut except for a near-inaudible hum.
 * Eco do Mito: when dropping levels, the layers fade very slowly (60-90s).
 */
class MythosSchedulerClass {
  private static instance: MythosSchedulerClass
  private currentLevel: MythosLevel = 1
  private isVacuumActive = false

  private layerGain = AudioEngine.ctx.createGain()
  private ambientVacuum = AudioEngine.ctx.createGain()
  private sfxVacuum = AudioEngine.ctx.createGain()

  private constructor() {
    this.layerGain.gain.value = LAYER_LEVELS[this.currentLevel]
    this.layerGain.connect(AudioEngine.bus.sfxBus)
    AudioEngine.insertEffect('ambientBus', this.ambientVacuum)
    AudioEngine.insertEffect('sfxBus', this.sfxVacuum)
  }

  static getInstance(): MythosSchedulerClass {
    if (!MythosSchedulerClass.instance) {
      MythosSchedulerClass.instance = new MythosSchedulerClass()
    }
    return MythosSchedulerClass.instance
  }

  /** Applies the state of the game. The rules are in state/mythos-rules.ts. */
  apply({ level, isVacuum }: { level: MythosLevel; isVacuum: boolean }): void {
    if (level !== this.currentLevel) this.setLevel(level)
    if (isVacuum === this.isVacuumActive) return
    if (isVacuum) this.triggerVacuum()
    else this.releaseVacuum()
  }

  /** Silences the layers and gives every bus back, whatever was happening. */
  suspend(): void {
    this.rampTo(this.layerGain.gain, 0, 0.5)
    this.currentLevel = 1
    if (this.isVacuumActive) this.releaseVacuum()
  }

  private setLevel(level: MythosLevel): void {
    // Eco do Mito: slow fade when backing down
    const timeConstant = level < this.currentLevel ? ECO_FADE_TIME / 3 : 0.5
    const gain = this.layerGain.gain
    const now = AudioEngine.ctx.currentTime
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(gain.value, now)
    gain.setTargetAtTime(LAYER_LEVELS[level], now, timeConstant)

    this.currentLevel = level
  }

  private triggerVacuum(): void {
    this.rampTo(this.sfxVacuum.gain, 0, 0.05)
    this.rampTo(this.ambientVacuum.gain, VACUUM_RESIDUAL, 0.05)
    this.isVacuumActive = true
  }

  private releaseVacuum(): void {
    this.rampTo(this.sfxVacuum.gain, 1, 2)
    this.rampTo(this.ambientVacuum.gain, 1, 2)
    this.isVacuumActive = false
  }

  private rampTo(gain: AudioParam, value: number, seconds: number): void {
    const now = AudioEngine.ctx.currentTime
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(gain.value, now)
    gain.linearRampToValueAtTime(value, now + seconds)
  }
}

export const MythosScheduler = MythosSchedulerClass.getInstance()
