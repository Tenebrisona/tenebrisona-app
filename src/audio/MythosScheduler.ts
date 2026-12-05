import { AudioEngine } from './AudioEngine'
import { BusGate } from './BusGate'
import { mythosLayers } from './MythosLayers'
import { NativeSounds } from './NativeSounds'
import { rampTo } from './ramp'
import { recordedVoice } from './RecordedVoice'
import type { SoundHandle } from './sounds'
import type { MythosLevel } from '../shared/types/audio.types'

const CUT_SECONDS = 0.05
const RISE_SECONDS = 2
/** For the layers to give their place to a scene. */
const REPLACED_SECONDS = 3
/** For a blow that breaks the vacuum. */
const BREAK_SECONDS = 0.02

const SLOTS = {
  bed: 'mythos.level1_bed',
  drone: 'mythos.level2_drone',
  ambience: 'mythos.level3_ambience',
  heartbeat: 'mythos.level3_heartbeat'
} as const
type LayerId = keyof typeof SLOTS

/** Everything that sounds at each level. What is not here goes away. */
const LAYERS: Record<MythosLevel | 'vacuum', readonly LayerId[]> = {
  1: ['bed'],
  2: ['drone'],
  3: ['ambience', 'heartbeat'],
  vacuum: []
}
/** What is left of them under a scene that has a music of its own for the levels. */
const REPLACED: Record<MythosLevel, readonly LayerId[]> = { 1: LAYERS[1], 2: [], 3: [] }

/** Keeps playing during the echo, and picks up from there if the level rises again. */
class Layer {
  private readonly gain = AudioEngine.ctx.createGain()
  private readonly slot: (typeof SLOTS)[LayerId]
  private playing: SoundHandle | null = null
  private stopTimer: ReturnType<typeof setTimeout> | null = null
  /** When the fall in progress ends, in the time of the AudioContext. */
  private silentAt = Infinity

  constructor(slot: (typeof SLOTS)[LayerId]) {
    this.slot = slot
    this.gain.gain.value = 0
    this.gain.connect(mythosLayers)
  }

  rise(): void {
    if (this.stopTimer !== null) clearTimeout(this.stopTimer)
    this.stopTimer = null
    this.silentAt = Infinity
    this.playing ??= NativeSounds.start(this.slot, this.gain)
    rampTo(this.gain.gain, 1, RISE_SECONDS)
  }

  /** Without a time, it takes the Eco do Mito of the slot. A fall in progress goes on, unless this one ends sooner. */
  fall(seconds = NativeSounds.param(this.slot, 'echo_seconds')): void {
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
 * Level 1: only the Keeper's ambience, and a quiet bed if it is turned on
 * Level 2: + a continuous low drone
 * Level 3: a dark air in the place of the drone, and an oppressive heartbeat
 *
 * Whatever does not belong to the new level fades in its Eco do Mito and is destroyed.
 *
 * Vacuum: an instant cut of everything, recorded lines too, but the Keeper's live
 * voice and a hum that is hardly heard. Both go through the voice bus, which the
 * vacuum leaves open; recorded lines have a volume of their own on the way to it.
 */
class MythosSchedulerClass {
  private static instance: MythosSchedulerClass
  /** Null outside the session, where not even level 1 has a sound. */
  private currentLevel: MythosLevel | null = null
  private hum: SoundHandle | null = null
  private isVacuumActive = false
  private isReplaced = false

  private readonly vacuum = new BusGate(['ambientBus', 'sfxBus', 'madnessBus'])
  private readonly layers: Record<LayerId, Layer> = {
    bed: new Layer(SLOTS.bed),
    drone: new Layer(SLOTS.drone),
    ambience: new Layer(SLOTS.ambience),
    heartbeat: new Layer(SLOTS.heartbeat)
  }

  private constructor() {}

  static getInstance(): MythosSchedulerClass {
    if (!MythosSchedulerClass.instance) {
      MythosSchedulerClass.instance = new MythosSchedulerClass()
    }
    return MythosSchedulerClass.instance
  }

  /** Applies the state of the game. The rules are in state/mythos-rules.ts. `isBroken`: something that must be heard ends the vacuum. */
  apply({ level, isVacuum }: { level: MythosLevel; isVacuum: boolean }, isBroken = false): void {
    if (level === this.currentLevel && isVacuum === this.isVacuumActive) return
    this.currentLevel = level
    // The vacuum destroys the layers too: a muted one would come back with the sound, at the wrong level
    if (isVacuum) this.keepOnly(LAYERS.vacuum, CUT_SECONDS)
    else this.playLevel(level)
    if (isVacuum === this.isVacuumActive) return
    if (isVacuum) this.triggerVacuum()
    else this.releaseVacuum(isBroken ? BREAK_SECONDS : RISE_SECONDS)
  }

  /** A scene plays in the place of the layers of levels II and III. The vacuum is as always. */
  setReplaced(isReplaced: boolean): void {
    if (isReplaced === this.isReplaced) return
    this.isReplaced = isReplaced
    if (this.currentLevel !== null && !this.isVacuumActive) this.playLevel(this.currentLevel)
  }

  /** Silences the layers and gives every bus back, whatever was happening. */
  suspend(): void {
    this.currentLevel = null
    this.keepOnly([], 0.5)
    if (this.isVacuumActive) this.releaseVacuum()
  }

  private playLevel(level: MythosLevel): void {
    if (this.isReplaced) this.keepOnly(REPLACED[level], REPLACED_SECONDS)
    else this.keepOnly(LAYERS[level])
  }

  private keepOnly(wanted: readonly LayerId[], fallSeconds?: number): void {
    for (const id of Object.keys(this.layers) as LayerId[]) {
      if (wanted.includes(id)) this.layers[id].rise()
      else this.layers[id].fall(fallSeconds)
    }
  }

  private triggerVacuum(): void {
    this.vacuum.to(0, CUT_SECONDS)
    rampTo(recordedVoice.gain, 0, CUT_SECONDS)
    this.hum = NativeSounds.start('mythos.vacuum_hum', AudioEngine.bus.voiceBus)
    this.isVacuumActive = true
  }

  private releaseVacuum(seconds = RISE_SECONDS): void {
    this.vacuum.to(1, seconds)
    rampTo(recordedVoice.gain, 1, RISE_SECONDS)
    this.hum?.stop(1)
    this.hum = null
    this.isVacuumActive = false
  }
}

export const MythosScheduler = MythosSchedulerClass.getInstance()
