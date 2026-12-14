import { AssetPlayer } from './AssetPlayer'
import { AudioEngine } from './AudioEngine'
import { BusGate } from './BusGate'
import { NativeSounds } from './NativeSounds'
import { glideTo, rampTo } from './ramp'
import { createEars, earsReady } from './spatial-dsp'
import type { PacedHandle, SoundHandle } from './sounds'
import { EARS_GAIN, SPATIAL_DISTANCE } from '../shared/spatial'
import type { ChaseDistance, ChaseStyle } from '../shared/types/chase.types'
import { dangerOf } from '../state/chase-rules'
import type { ChaseState } from '../state/chase-rules'

/**
 * The way of the loops of a chase into the madnessBus. VoiceDucking lowers it while
 * the Keeper speaks, and leaves the blows of the chase as loud as they were.
 */
export const chaseLayers = new GainNode(AudioEngine.ctx)
chaseLayers.connect(AudioEngine.bus.madnessBus)

/** From one distance to the next. */
const STEP_SECONDS = 1
const STYLE_SECONDS = 0.5
const VACUUM_SECONDS = 0.05
/** From one kind of panner to the other, when who flees starts to hunt. */
const SWAP_SECONDS = 0.05

/** The levels of the mix already say how far they are. */
const NO_ROLLOFF = { ...SPATIAL_DISTANCE, rolloffFactor: 0 }
/** What hunts them from another world comes from above. In meters. */
const COSMIC_HEIGHT = 1.6

const STUMBLE = { fall: 0.03, hold: 0.22, rise: 0.25 }
const PUSH = { level: 0.25, fall: 0.3, rise: 0.8 }
const CAUGHT = { fall: 0.04, hold: 2.5, rise: 3 }
const ESCAPED = { fall: 1.2, clear: 3 }
const ABORT_SECONDS = 0.4

/** The low end of the music makes room for the pulse when they are within reach. */
const SHELF_HZ = 180
const SHELF_DB = -4.5

interface Mix {
  /** 0 is `far_bpm` and 1 is `near_bpm`: with the defaults, 108, 116, 134, 146 and 172 BPM. */
  pace: number
  pulse: { cutoff: number; q: number; level: number }
  pursuer: { cutoff: number; level: number }
  /** How far it goes to each side, and how many times `orbit_seconds` a turn takes. */
  orbit: { width: number; turns: number }
  /** Meters behind the head. Null for who hunts: the prey only has a side. */
  behind: number | null
}

const FLEE: Record<ChaseDistance, Mix> = {
  5: { pace: 0, pulse: { cutoff: 600, q: 0.7, level: 0.5 }, pursuer: { cutoff: 360, level: 0.28 }, orbit: { width: 0, turns: 3 }, behind: 4.5 },
  4: { pace: 0.125, pulse: { cutoff: 850, q: 0.7, level: 0.58 }, pursuer: { cutoff: 400, level: 0.36 }, orbit: { width: 0, turns: 3 }, behind: 3.4 },
  3: { pace: 0.4, pulse: { cutoff: 1600, q: 0.7, level: 0.7 }, pursuer: { cutoff: 1250, level: 0.6 }, orbit: { width: 0.4, turns: 2.2 }, behind: 2.3 },
  2: { pace: 0.6, pulse: { cutoff: 2600, q: 0.7, level: 0.82 }, pursuer: { cutoff: 1600, level: 0.78 }, orbit: { width: 0.6, turns: 1.6 }, behind: 1.2 },
  1: { pace: 1, pulse: { cutoff: 5200, q: 0.7, level: 0.95 }, pursuer: { cutoff: 4800, level: 1 }, orbit: { width: 0.85, turns: 1 }, behind: 0.42 }
}

/** Who hunts hears their own steps, brighter and in a narrow band, and the prey as a point ahead. */
const asHunter = ({ pace, pulse, pursuer, orbit }: Mix): Mix => ({
  pace,
  // In dB, for a low-pass
  pulse: { cutoff: pulse.cutoff * 1.35, q: 4, level: Math.min(1, pulse.level * 1.12) },
  pursuer: { cutoff: pursuer.cutoff * 0.85, level: pursuer.level * 0.55 },
  orbit: { ...orbit, width: orbit.width * 0.35 },
  behind: null
})

const mixOf = ({ role, distance }: ChaseState): Mix => (role === 'flee' ? FLEE[distance] : asHunter(FLEE[distance]))
const turnHz = ({ orbit }: Mix) => 1 / (NativeSounds.param('chase.pursuer_loop', 'orbit_seconds') * orbit.turns)

/** Where the pursuer is heard: a point behind the head, or a side for the prey of who hunts. The orbit moves it. */
class PursuerPlace {
  readonly isBehind: boolean
  readonly input: AudioNode
  /** Of the orbit: in meters behind the head, or in parts of a side. */
  readonly width: GainNode
  readonly output: GainNode
  private readonly full: number
  /** Null without a point in the air. */
  private readonly depth: AudioParam | null = null

  constructor(mix: Mix, style: ChaseStyle, fadeIn: number) {
    const { ctx } = AudioEngine
    this.isBehind = mix.behind !== null
    let side: AudioParam
    if (mix.behind === null) {
      const panner = new StereoPannerNode(ctx)
      this.input = panner
      side = panner.pan
    } else {
      const { node, params } = createEars(ctx, NO_ROLLOFF)
      this.input = node
      side = params[0]
      // Without three dimensions there is only a side, as for who hunts
      if (params.length === 3) {
        params[1].value = style === 'cosmic' ? COSMIC_HEIGHT : 0
        params[2].value = mix.behind
        this.depth = params[2]
      }
    }
    // Measured in Chromium with noise, thumps and clicks: a peak comes out at most 1.45 times as high, below the 1.97 of a stereo panner
    this.full = this.depth ? EARS_GAIN : 1
    this.width = new GainNode(ctx, { gain: this.widthOf(mix) })
    this.output = new GainNode(ctx, { gain: fadeIn > 0 ? 0 : this.full })
    if (fadeIn > 0) rampTo(this.output.gain, this.full, fadeIn)
    this.width.connect(side)
    this.input.connect(this.output)
  }

  setMix(mix: Mix, seconds: number): void {
    if (this.depth && mix.behind !== null) rampTo(this.depth, mix.behind, seconds)
    rampTo(this.width.gain, this.widthOf(mix), seconds)
  }

  disconnect(): void {
    for (const node of [this.width, this.input, this.output]) node.disconnect()
  }

  /** The same share of the way behind at any distance, so the angle opens as they get closer. */
  private widthOf({ orbit, behind }: Mix): number {
    return this.depth && behind !== null ? orbit.width * behind : orbit.width
  }
}

/**
 * The two loops of one place, with their filters and the orbit. The nodes live as long
 * as the loops: Chromium loses the ramps of a filter that has nothing to filter.
 */
class ChaseLoops {
  readonly style: ChaseStyle
  private readonly pulse: PacedHandle
  private readonly pursuer: PacedHandle
  private readonly pulseFilter: BiquadFilterNode
  private readonly pulseGain: GainNode
  private readonly pursuerFilter: BiquadFilterNode
  private readonly pursuerGain: GainNode
  private readonly turn: OscillatorNode
  private place: PursuerPlace
  /** Also the ones that still fade out. */
  private readonly places = new Set<PursuerPlace>()
  private readonly output: GainNode

  constructor(style: ChaseStyle, mix: Mix, level: number, fadeIn: number) {
    const { ctx } = AudioEngine
    this.style = style
    this.output = new GainNode(ctx, { gain: fadeIn > 0 ? 0 : level })
    if (fadeIn > 0) this.setLevel(level, fadeIn)
    this.pulseFilter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: mix.pulse.cutoff, Q: mix.pulse.q })
    this.pulseGain = new GainNode(ctx, { gain: mix.pulse.level })
    this.pursuerFilter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: mix.pursuer.cutoff, Q: 0.7 })
    this.pursuerGain = new GainNode(ctx, { gain: mix.pursuer.level })
    this.turn = new OscillatorNode(ctx, { frequency: turnHz(mix) })
    this.pulseFilter.connect(this.pulseGain).connect(this.output)
    this.pursuerGain.connect(this.output)
    // Who hunts now may flee later
    void earsReady()
    this.place = this.enter(mix, 0)
    this.output.connect(chaseLayers)
    this.turn.start()
    const chase = { style, pace: mix.pace }
    this.pulse = NativeSounds.start('chase.pulse_loop', this.pulseFilter, { chase })
    this.pursuer = NativeSounds.start('chase.pursuer_loop', this.pursuerFilter, { chase })
  }

  setMix(mix: Mix, seconds: number): void {
    this.pulse.setPace(mix.pace, seconds)
    this.pursuer.setPace(mix.pace, seconds)
    glideTo(this.pulseFilter.frequency, mix.pulse.cutoff, seconds)
    rampTo(this.pulseFilter.Q, mix.pulse.q, seconds)
    rampTo(this.pulseGain.gain, mix.pulse.level, seconds)
    glideTo(this.pursuerFilter.frequency, mix.pursuer.cutoff, seconds)
    rampTo(this.pursuerGain.gain, mix.pursuer.level, seconds)
    // Only the speed changes, never the place, so the orbit has no jump
    rampTo(this.turn.frequency, turnHz(mix), seconds)
    if (this.place.isBehind === (mix.behind !== null)) this.place.setMix(mix, seconds)
    else this.swap(mix)
  }

  setLevel(level: number, seconds: number): void {
    rampTo(this.output.gain, level, seconds)
  }

  stop(fadeSeconds: number): void {
    this.pulse.stop(fadeSeconds)
    this.pursuer.stop(fadeSeconds)
    // Late on purpose, as in NativeSounds: the clock of the sound falls behind on a busy computer
    setTimeout(() => {
      this.turn.stop()
      const nodes = [this.turn, this.pulseFilter, this.pulseGain, this.pursuerFilter, ...this.places, this.pursuerGain, this.output]
      nodes.forEach((node) => node.disconnect())
      this.places.clear()
    }, fadeSeconds * 1000 + 500)
  }

  private enter(mix: Mix, fadeIn: number): PursuerPlace {
    const place = new PursuerPlace(mix, this.style, fadeIn)
    this.pursuerFilter.connect(place.input)
    this.turn.connect(place.width)
    place.output.connect(this.pursuerGain)
    this.places.add(place)
    return place
  }

  /** One panner takes the place of the other, in the same moment of the orbit. */
  private swap(mix: Mix): void {
    const old = this.place
    this.place = this.enter(mix, SWAP_SECONDS)
    rampTo(old.output.gain, 0, SWAP_SECONDS)
    setTimeout(() => {
      // The loops may have stopped meanwhile, and then nothing is connected
      if (!this.places.delete(old)) return
      this.pursuerFilter.disconnect(old.input)
      this.turn.disconnect(old.width)
      old.disconnect()
    }, SWAP_SECONDS * 1000 + 500)
  }
}

type BlowId = 'chase.obstacle_crash' | 'chase.maneuver_surge' | 'chase.escape_relief' | 'chase.caught_impact'
type Timer = ReturnType<typeof setTimeout>

interface Applied {
  chase: ChaseState
  isPushing: boolean
  isVacuum: boolean
}

/**
 * ChaseAudio — Perseguição. A pulse that speeds up and a presence that closes in, over
 * the music of the Keeper, and a blow for each thing that happens on the way.
 *
 * The rules are in state/chase-rules.ts. "Parar tudo" also ends the chase there, and the
 * loops stop with it.
 */
class ChaseAudioClass {
  private static instance: ChaseAudioClass
  private readonly stumbleGate = new BusGate(['ambientBus'])
  private readonly caughtGate = new BusGate(['ambientBus', 'sfxBus'])
  private readonly shelf = new BiquadFilterNode(AudioEngine.ctx, { type: 'lowshelf', frequency: SHELF_HZ, gain: 0 })
  private loops: ChaseLoops | null = null
  /** Null outside the session. */
  private last: Applied | null = null
  /** One at a time: a new one takes the place of the old one. */
  private blow: { id: BlowId; sound: SoundHandle; isEnd: boolean } | null = null
  private stumbleTimer: Timer | null = null
  private caughtTimer: Timer | null = null
  private readonly listeners = new Set<() => void>()

  private constructor() {
    AudioEngine.insertEffect('ambientBus', this.shelf)
    AssetPlayer.onStopAll(() => this.clear(0.3, 0.5))
    NativeSounds.onChange((id) => {
      if (id === 'chase.pursuer_loop' && this.last) this.loops?.setMix(mixOf(this.last.chase), STEP_SECONDS)
      // A sound that is off waits to be turned on again, and this one is over
      if (id === this.blow?.id && !NativeSounds.config(id).enabled) this.dropBlow(0.3)
    })
  }

  static getInstance(): ChaseAudioClass {
    if (!ChaseAudioClass.instance) {
      ChaseAudioClass.instance = new ChaseAudioClass()
    }
    return ChaseAudioClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Whether the end of a chase is still heard, or still holds the music down. */
  isEnding = (): boolean => this.blow?.isEnd === true || this.caughtTimer !== null

  apply(chase: ChaseState, { isPushing, isVacuum }: { isPushing: boolean; isVacuum: boolean }): void {
    const before = this.last
    this.last = { chase, isPushing, isVacuum }
    const wasActive = before?.chase.isActive === true
    // What had happened when the screen opened is not heard again
    const happened = before && chase.happenings > before.chase.happenings ? chase.lastEvent : null

    if (isVacuum && !before?.isVacuum) this.clear(VACUUM_SECONDS, 0.5)
    if (!chase.isActive) {
      if (wasActive) this.finish(happened)
      return
    }
    if (!wasActive) this.clear(0.3, 0.5)
    if (!wasActive || chase.distance !== before.chase.distance) this.sculpt(dangerOf(chase.distance) === 'reach', STEP_SECONDS)
    if (isVacuum) {
      this.stopLoops(VACUUM_SECONDS)
      return
    }
    this.follow(chase, before)
    if (happened === 'obstacle_failed') this.stumble(chase.style)
    if (happened === 'obstacle_cleared') this.strike('chase.maneuver_surge', chase.style)
  }

  suspend(): void {
    this.last = null
    this.clear(0.3, 0.5)
    this.stopLoops(0.3)
    this.sculpt(false, 0.5)
  }

  /** Brings the loops to the state, whatever was playing. */
  private follow(chase: ChaseState, before: Applied | null): void {
    const mix = mixOf(chase)
    if (this.loops?.style !== chase.style) {
      const isSwitch = this.loops !== null
      this.stopLoops(STYLE_SECONDS)
      this.loops = new ChaseLoops(chase.style, mix, this.level, isSwitch ? STYLE_SECONDS : 0)
      return
    }
    if (chase.distance !== before?.chase.distance || chase.role !== before.chase.role) this.loops.setMix(mix, STEP_SECONDS)
    const isPushing = this.last!.isPushing
    // In a stumble, the return already goes to the right level
    if (isPushing !== before?.isPushing && this.stumbleTimer === null) this.loops.setLevel(this.level, isPushing ? PUSH.fall : PUSH.rise)
  }

  /** Of the two loops together. */
  private get level(): number {
    if (this.stumbleTimer !== null) return 0
    return this.last?.isPushing ? PUSH.level : 1
  }

  private stumble(style: ChaseStyle): void {
    if (this.stumbleTimer !== null) clearTimeout(this.stumbleTimer)
    this.stumbleTimer = setTimeout(() => this.recover(STUMBLE.rise), (STUMBLE.fall + STUMBLE.hold) * 1000)
    this.stumbleGate.to(0, STUMBLE.fall)
    this.loops?.setLevel(0, STUMBLE.fall)
    this.strike('chase.obstacle_crash', style)
  }

  private recover(seconds: number): void {
    if (this.stumbleTimer === null) return
    clearTimeout(this.stumbleTimer)
    this.stumbleTimer = null
    this.stumbleGate.to(1, seconds)
    this.loops?.setLevel(this.level, seconds)
  }

  /** Without an outcome, the chase was called off. */
  private finish(outcome: ChaseState['lastEvent']): void {
    const { style } = this.last!.chase
    if (outcome === 'caught') {
      this.stopLoops(CAUGHT.fall)
      this.caughtGate.to(0, CAUGHT.fall)
      // Slower than the cut, or the music would show between the two
      this.recover(STUMBLE.rise)
      this.caughtTimer = setTimeout(() => {
        this.caughtTimer = null
        this.caughtGate.to(1, CAUGHT.rise)
        this.notify()
      }, CAUGHT.hold * 1000)
      this.sculpt(false, CAUGHT.hold)
      this.strike('chase.caught_impact', style)
      this.notify()
      return
    }
    const hasEscaped = outcome === 'escaped'
    this.stopLoops(hasEscaped ? ESCAPED.fall : ABORT_SECONDS)
    this.clear(ABORT_SECONDS, ABORT_SECONDS)
    this.sculpt(false, hasEscaped ? ESCAPED.clear : ABORT_SECONDS)
    if (hasEscaped) this.strike('chase.escape_relief', style)
  }

  private strike(id: BlowId, style: ChaseStyle): void {
    this.dropBlow(0.1)
    // Turned off, it would never tell that it ended
    if (!NativeSounds.config(id).enabled) return
    const sound = NativeSounds.start(id, AudioEngine.bus.madnessBus, {
      // The place alone: a blow has no pace
      chase: { style, pace: 1 },
      onEnded: () => {
        if (this.blow?.sound !== sound) return
        this.blow = null
        this.notify()
      }
    })
    this.blow = { id, sound, isEnd: id === 'chase.escape_relief' || id === 'chase.caught_impact' }
    this.notify()
  }

  private dropBlow(fadeSeconds: number): void {
    if (!this.blow) return
    this.blow.sound.stop(fadeSeconds)
    this.blow = null
    this.notify()
  }

  /** Ends the blow, and gives the music back. */
  private clear(fadeSeconds: number, returnSeconds: number): void {
    this.dropBlow(fadeSeconds)
    this.recover(returnSeconds)
    // Also when it is already on its way back, which takes long
    this.caughtGate.to(1, returnSeconds)
    if (this.caughtTimer === null) return
    clearTimeout(this.caughtTimer)
    this.caughtTimer = null
    this.notify()
  }

  private stopLoops(fadeSeconds: number): void {
    this.loops?.stop(fadeSeconds)
    this.loops = null
  }

  private sculpt(isOn: boolean, seconds: number): void {
    rampTo(this.shelf.gain, isOn ? SHELF_DB : 0, seconds)
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener())
  }
}

export const ChaseAudio = ChaseAudioClass.getInstance()
