import { AudioEngine } from './AudioEngine'
import { glideTo, rampTo } from './ramp'
import { between, startLookAhead, startWhispers } from './sounds'
import type { LookAhead, SoundHandle } from './sounds'
import type { SanityThreshold } from '../shared/types/audio.types'

const FALL_SECONDS = 1.5
/** Recuperação traumática: the sound tries to come back, slips, and only then heals. */
const RECOVERY_SECONDS = 40
const RECOVERY_STEPS = [[0.3, 0.6], [0.5, 0.25], [1, 1]] as const

const ECHO_DELAY = 0.42
const ECHO_FEEDBACK = 0.45
/** A record that skips repeats one short piece. */
const SKIP_LENGTH = 0.11
const SCAR_VOLUME = 0.01

interface Sound {
  /** Hz of the low-pass filter. */
  cutoff: number
  /** Seconds that the moving delay swings; more makes it further out of tune. */
  wow: number
  echo: number
}

const SOUNDS: Record<SanityThreshold, Sound> = {
  // About 0, 15, 30 and 30 cents out of tune at the 0.17 Hz of the swing
  normal: { cutoff: 20000, wow: 0, echo: 0 },
  stressed: { cutoff: 9000, wow: 0.008, echo: 0.3 },
  broken: { cutoff: 4500, wow: 0.016, echo: 0.4 },
  abyss: { cutoff: 200, wow: 0.016, echo: 0.4 }
}
const ORDER: readonly SanityThreshold[] = ['abyss', 'broken', 'stressed', 'normal']
const WOW_HZ = 0.17

/**
 * SanityDistortion — the music goes mad with the group. The limits, in points,
 * are in state/group-sanity.ts.
 *
 *   normal    clean
 *   stressed  slightly out of tune, with a lasting echo
 *   broken    + skips like a scratched record, and whispers now and then
 *   abyss     as if under water, with sharp whispers inside the head
 *
 * On the ambient bus:  filter → wow (moving delay) → skip → echo →
 * On the madness bus:  whispers, and the scar of an indefinite insanity
 */
class SanityDistortionClass {
  private static instance: SanityDistortionClass
  private current: SanityThreshold = 'normal'
  private readonly filter = new BiquadFilterNode(AudioEngine.ctx, { type: 'lowpass', frequency: SOUNDS.normal.cutoff })
  private readonly wowDepth = new GainNode(AudioEngine.ctx, { gain: 0 })
  private readonly echo = new GainNode(AudioEngine.ctx, { gain: 0 })
  private readonly skip: Skip
  private skips: LookAhead | null = null
  private whispers: SoundHandle | null = null
  private scar: { sound: SoundHandle; gain: GainNode } | null = null

  private constructor() {
    const { ctx } = AudioEngine
    const wow = new DelayNode(ctx, { delayTime: 0.03 })
    const swing = new OscillatorNode(ctx, { frequency: WOW_HZ })
    swing.connect(this.wowDepth).connect(wow.delayTime)
    swing.start()

    this.skip = new Skip(ctx)
    const output = new GainNode(ctx)
    const delay = new DelayNode(ctx, { delayTime: ECHO_DELAY })
    const feedback = new GainNode(ctx, { gain: ECHO_FEEDBACK })
    const dull = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2200 })

    this.filter.connect(wow).connect(this.skip.input)
    this.skip.output.connect(output)
    this.skip.output.connect(this.echo).connect(delay).connect(dull).connect(output)
    dull.connect(feedback).connect(delay)
    AudioEngine.insertEffect('ambientBus', this.filter, output)
  }

  static getInstance(): SanityDistortionClass {
    if (!SanityDistortionClass.instance) {
      SanityDistortionClass.instance = new SanityDistortionClass()
    }
    return SanityDistortionClass.instance
  }

  applyThreshold(threshold: SanityThreshold): void {
    if (threshold === this.current) return
    const isRecovering = ORDER.indexOf(threshold) > ORDER.indexOf(this.current)
    this.change(threshold, isRecovering)
  }

  /** Cicatriz Sonora: whispers at 1%, for as long as someone is indefinitely insane. */
  setScar(isScarred: boolean): void {
    if (isScarred === (this.scar !== null)) return
    if (this.scar) {
      const { sound, gain } = this.scar
      sound.stop(1)
      setTimeout(() => gain.disconnect(), 1500)
      this.scar = null
      return
    }
    const gain = new GainNode(AudioEngine.ctx, { gain: SCAR_VOLUME })
    gain.connect(AudioEngine.bus.madnessBus)
    this.scar = { sound: startWhispers(AudioEngine.ctx, gain), gain }
  }

  /** Gives back the clean sound right away, when the session screen closes. */
  suspend(): void {
    this.change('normal', false)
    this.setScar(false)
  }

  private change(threshold: SanityThreshold, isRecovering: boolean): void {
    this.current = threshold
    const { cutoff, wow, echo } = SOUNDS[threshold]
    const params = [this.filter.frequency, this.wowDepth.gain, this.echo.gain] as const
    if (isRecovering) {
      recover(params[0], cutoff, true)
      recover(params[1], wow, false)
      recover(params[2], echo, false)
    } else {
      glideTo(params[0], cutoff, FALL_SECONDS)
      rampTo(params[1], wow, FALL_SECONDS)
      rampTo(params[2], echo, FALL_SECONDS)
    }

    this.whispers?.stop(2)
    this.whispers = null
    if (threshold === 'broken' || threshold === 'abyss') {
      const isSharp = threshold === 'abyss'
      this.whispers = startWhispers(AudioEngine.ctx, AudioEngine.bus.madnessBus, { sharp: isSharp, sparse: !isSharp })
    }

    this.skips?.stop()
    this.skips = null
    this.skip.reset()
    if (threshold === 'broken') {
      this.skips = startLookAhead({
        now: () => AudioEngine.currentTime,
        first: AudioEngine.currentTime + 1,
        next: (time) => {
          const seconds = SKIP_LENGTH * Math.round(between(Math.random, 2, 7))
          this.skip.at(time, seconds)
          return time + seconds + between(Math.random, 1.5, 6)
        }
      })
    }
  }
}

/** Goes to the value by RECOVERY_STEPS; a frequency moves in ratios. */
function recover(param: AudioParam, target: number, isFrequency: boolean): void {
  const from = param.value
  const now = AudioEngine.currentTime
  param.cancelScheduledValues(now)
  param.setValueAtTime(from, now)
  for (const [time, progress] of RECOVERY_STEPS) {
    const at = now + time * RECOVERY_SECONDS
    if (isFrequency) param.exponentialRampToValueAtTime(from * (target / from) ** progress, at)
    else param.linearRampToValueAtTime(from + (target - from) * progress, at)
  }
}

/** Repeats the last SKIP_LENGTH seconds, by closing a delay on itself. */
class Skip {
  readonly input: GainNode
  readonly output: GainNode
  private readonly dry: GainNode
  private readonly feed: GainNode
  private readonly loop: GainNode
  private readonly wet: GainNode

  constructor(ctx: AudioContext) {
    this.input = new GainNode(ctx)
    this.output = new GainNode(ctx)
    this.dry = new GainNode(ctx)
    this.feed = new GainNode(ctx)
    this.loop = new GainNode(ctx, { gain: 0 })
    this.wet = new GainNode(ctx, { gain: 0 })
    const delay = new DelayNode(ctx, { delayTime: SKIP_LENGTH })
    this.input.connect(this.dry).connect(this.output)
    this.input.connect(this.feed).connect(delay)
    delay.connect(this.loop).connect(delay)
    delay.connect(this.wet).connect(this.output)
  }

  /** Drops a skip that was scheduled ahead or is happening. */
  reset(): void {
    rampTo(this.dry.gain, 1, 0.01)
    rampTo(this.feed.gain, 1, 0.01)
    rampTo(this.loop.gain, 0, 0.01)
    rampTo(this.wet.gain, 0, 0.01)
  }

  at(time: number, seconds: number): void {
    const flip = (node: GainNode, during: number) => {
      const { gain } = node
      gain.setValueAtTime(1 - during, time)
      gain.linearRampToValueAtTime(during, time + 0.004)
      gain.setValueAtTime(during, time + seconds)
      gain.linearRampToValueAtTime(1 - during, time + seconds + 0.004)
    }
    flip(this.dry, 0)
    flip(this.feed, 0)
    flip(this.loop, 1)
    flip(this.wet, 1)
  }
}

export const SanityDistortion = SanityDistortionClass.getInstance()
