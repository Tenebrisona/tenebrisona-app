import { AudioEngine } from './AudioEngine'
import { BusGate } from './BusGate'
import { rampTo } from './ramp'
import { recordedVoice } from './RecordedVoice'
import { startDrone, startHeartbeat, startIndustrialPulse, startResidualHum } from './sounds'
import type { SoundHandle } from './sounds'
import type { MythosLevel } from '../shared/types/audio.types'

/** Eco do Mito: how long a layer takes to go away when its level is left. Longer, and it sounds like the old level never ended. */
const ECHO_SECONDS = 3
const CUT_SECONDS = 0.05
const RISE_SECONDS = 2
const ENCOUNTER_BPM = 84

type LayerId = 'drone' | 'heartbeat' | 'industrial'

/** Everything that sounds at each level. What is not here goes away. */
const LAYERS: Record<MythosLevel | 'vacuum', readonly LayerId[]> = {
  1: [],
  2: ['drone'],
  3: ['drone', 'heartbeat', 'industrial'],
  vacuum: []
}

/** Keeps playing during the echo, and picks up from there if the level rises again. */
class Layer {
  private readonly gain = AudioEngine.ctx.createGain()
  private readonly start: (destination: AudioNode) => SoundHandle
  private playing: SoundHandle | null = null
  private stopTimer: ReturnType<typeof setTimeout> | null = null
  /** When the fall in progress ends, in the time of the AudioContext. */
  private silentAt = Infinity

  constructor(start: (destination: AudioNode) => SoundHandle) {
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
      // Already silent: a second fade could be heard under a layer that rises right now
      this.playing?.stop(0)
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
 * Whatever does not belong to the new level fades in ECHO_SECONDS and is destroyed.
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
  private readonly layers: Record<LayerId, Layer> = {
    drone: new Layer((to) => startDrone(AudioEngine.ctx, to)),
    heartbeat: new Layer((to) => startHeartbeat(AudioEngine.ctx, to, { bpm: ENCOUNTER_BPM })),
    industrial: new Layer((to) => startIndustrialPulse(AudioEngine.ctx, to, { bpm: ENCOUNTER_BPM }))
  }

  private constructor() {}

  static getInstance(): MythosSchedulerClass {
    if (!MythosSchedulerClass.instance) {
      MythosSchedulerClass.instance = new MythosSchedulerClass()
    }
    return MythosSchedulerClass.instance
  }

  /** Applies the state of the game. The rules are in state/mythos-rules.ts. */
  apply({ level, isVacuum }: { level: MythosLevel; isVacuum: boolean }): void {
    if (level === this.currentLevel && isVacuum === this.isVacuumActive) return
    this.currentLevel = level
    // The vacuum destroys the layers too: a muted one would come back with the sound, at the wrong level
    if (isVacuum) this.keepOnly(LAYERS.vacuum, CUT_SECONDS)
    else this.keepOnly(LAYERS[level], ECHO_SECONDS)
    if (isVacuum === this.isVacuumActive) return
    if (isVacuum) this.triggerVacuum()
    else this.releaseVacuum()
  }

  /** Silences the layers and gives every bus back, whatever was happening. */
  suspend(): void {
    this.currentLevel = 1
    this.keepOnly([], 0.5)
    if (this.isVacuumActive) this.releaseVacuum()
  }

  private keepOnly(wanted: readonly LayerId[], fallSeconds: number): void {
    for (const id of Object.keys(this.layers) as LayerId[]) {
      if (wanted.includes(id)) this.layers[id].rise()
      else this.layers[id].fall(fallSeconds)
    }
  }

  private triggerVacuum(): void {
    this.vacuum.to(0, CUT_SECONDS)
    rampTo(recordedVoice.gain, 0, CUT_SECONDS)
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
