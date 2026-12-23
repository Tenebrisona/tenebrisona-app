import { AudioEngine } from './AudioEngine'
import { BusGate } from './BusGate'
import { rampTo } from './ramp'
import { recordedVoice } from './RecordedVoice'
import { startDrone, startHeartbeat, startIndustrialPulse, startResidualHum } from './sounds'
import type { SoundHandle } from './sounds'
import type { MythosLevel } from '../shared/types/audio.types'

/** Eco do Mito: how long the layers take to go away when the level drops. */
const ECHO_SECONDS = 75
const RISE_SECONDS = 2
const ENCOUNTER_BPM = 84

/** Keeps playing during the echo, and picks up from there if the level rises again. */
class Layer {
  private readonly gain = AudioEngine.ctx.createGain()
  private readonly start: (destination: AudioNode) => SoundHandle[]
  private playing: SoundHandle[] | null = null
  private stopTimer: ReturnType<typeof setTimeout> | null = null
  /** When the fall in progress ends, in the time of the AudioContext. */
  private silentAt = Infinity

  constructor(start: (destination: AudioNode) => SoundHandle[]) {
    this.start = start
    this.gain.gain.value = 0
    this.gain.connect(AudioEngine.bus.sfxBus)
  }

  rise(): void {
    if (this.stopTimer !== null) clearTimeout(this.stopTimer)
    this.stopTimer = null
    this.silentAt = Infinity
    this.playing ??= this.start(this.gain)
    rampTo(this.gain.gain, 1, RISE_SECONDS)
  }

  /** A fall in progress goes on, unless this one ends sooner. */
  fall(seconds: number): void {
    const silentAt = AudioEngine.currentTime + seconds
    if (!this.playing || silentAt >= this.silentAt) return
    this.silentAt = silentAt
    if (this.stopTimer !== null) clearTimeout(this.stopTimer)
    rampTo(this.gain.gain, 0, seconds)
    this.stopTimer = setTimeout(() => {
      this.playing?.forEach((sound) => sound.stop())
      this.playing = null
      this.stopTimer = null
      this.silentAt = Infinity
    }, seconds * 1000)
  }
}

/**
 * MythosScheduler — the sound of the Mythos Meter.
 *
 * Level 1: only the Keeper's ambience
 * Level 2: + a continuous low drone
 * Level 3: + an oppressive heartbeat and industrial hits
 *
 * Vacuum: an instant cut of everything, recorded lines too, but the Keeper's live
 * voice and a hum that is hardly heard. Both go through the voice bus, which the
 * vacuum leaves open; recorded lines have a volume of their own on the way to it.
 */
class MythosSchedulerClass {
  private static instance: MythosSchedulerClass
  private currentLevel: MythosLevel = 1
  private hum: SoundHandle | null = null
  private isVacuumActive = false

  private readonly vacuum = new BusGate(['ambientBus', 'sfxBus', 'madnessBus'])
  private readonly drone = new Layer((to) => [startDrone(AudioEngine.ctx, to)])
  private readonly encounter = new Layer((to) => [
    startHeartbeat(AudioEngine.ctx, to, { bpm: ENCOUNTER_BPM }),
    startIndustrialPulse(AudioEngine.ctx, to, { bpm: ENCOUNTER_BPM })
  ])

  private constructor() {}

  static getInstance(): MythosSchedulerClass {
    if (!MythosSchedulerClass.instance) {
      MythosSchedulerClass.instance = new MythosSchedulerClass()
    }
    return MythosSchedulerClass.instance
  }

  /** Applies the state of the game. The rules are in state/mythos-rules.ts. */
  apply({ level, isVacuum }: { level: MythosLevel; isVacuum: boolean }): void {
    if (level !== this.currentLevel) this.setLevel(level, ECHO_SECONDS)
    if (isVacuum === this.isVacuumActive) return
    if (isVacuum) this.triggerVacuum()
    else this.releaseVacuum()
  }

  /** Silences the layers and gives every bus back, whatever was happening. */
  suspend(): void {
    // Also ends an echo that was still going at level 1
    this.setLevel(1, 0.5)
    if (this.isVacuumActive) this.releaseVacuum()
  }

  private setLevel(level: MythosLevel, fallSeconds: number): void {
    if (level >= 2) this.drone.rise()
    else this.drone.fall(fallSeconds)
    if (level >= 3) this.encounter.rise()
    else this.encounter.fall(fallSeconds)
    this.currentLevel = level
  }

  private triggerVacuum(): void {
    this.vacuum.to(0, 0.05)
    rampTo(recordedVoice.gain, 0, 0.05)
    this.hum = startResidualHum(AudioEngine.ctx, AudioEngine.bus.voiceBus)
    this.isVacuumActive = true
  }

  private releaseVacuum(): void {
    this.vacuum.to(1, 2)
    rampTo(recordedVoice.gain, 1, 2)
    this.hum?.stop(1)
    this.hum = null
    this.isVacuumActive = false
  }
}

export const MythosScheduler = MythosSchedulerClass.getInstance()
