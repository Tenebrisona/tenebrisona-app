import { AudioEngine } from './AudioEngine'
import { NativeSounds } from './NativeSounds'
import { glideTo, rampTo } from './ramp'
import { RecordSkips } from './RecordSkips'
import type { SoundHandle } from './sounds'
import type { SanityThreshold } from '../shared/types/audio.types'

const FALL_SECONDS = 1.5
/** Recuperação traumática: the sound tries to come back, slips, and only then heals. */
const RECOVERY_SECONDS = 40
const RECOVERY_STEPS = [[0.3, 0.6], [0.5, 0.25], [1, 1]] as const

const ECHO_DELAY = 0.42
const ECHO_FEEDBACK = 0.45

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
  private readonly skips: RecordSkips
  private whispers: SoundHandle | null = null
  private scar: SoundHandle | null = null

  private constructor() {
    const { ctx } = AudioEngine
    const wow = new DelayNode(ctx, { delayTime: 0.03 })
    const swing = new OscillatorNode(ctx, { frequency: WOW_HZ })
    swing.connect(this.wowDepth).connect(wow.delayTime)
    swing.start()

    this.skips = new RecordSkips(ctx)
    const output = new GainNode(ctx)
    const delay = new DelayNode(ctx, { delayTime: ECHO_DELAY })
    const feedback = new GainNode(ctx, { gain: ECHO_FEEDBACK })
    const dull = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2200 })

    this.filter.connect(wow).connect(this.skips.input)
    this.skips.output.connect(output)
    this.skips.output.connect(this.echo).connect(delay).connect(dull).connect(output)
    dull.connect(feedback).connect(delay)
    AudioEngine.insertEffect('ambientBus', this.filter, output)
  }

  static getInstance(): SanityDistortionClass {
    if (!SanityDistortionClass.instance) {
      SanityDistortionClass.instance = new SanityDistortionClass()
    }
    return SanityDistortionClass.instance
  }

  /** A loss that was undone never happened, so nobody recovers from it. */
  applyThreshold(threshold: SanityThreshold, isUndo = false): void {
    if (threshold === this.current) return
    const isRecovering = !isUndo && ORDER.indexOf(threshold) > ORDER.indexOf(this.current)
    this.change(threshold, isRecovering)
  }

  /** Cicatriz Sonora: whispers, at 1% by default, for as long as someone is indefinitely insane. */
  setScar(isScarred: boolean): void {
    if (isScarred === (this.scar !== null)) return
    this.scar?.stop(1)
    this.scar = isScarred ? NativeSounds.start('madness.scar_whisper', AudioEngine.bus.madnessBus) : null
  }

  /** Gives back the clean sound right away, when the session screen closes. */
  suspend(seconds = FALL_SECONDS): void {
    this.change('normal', false, seconds)
    this.setScar(false)
  }

  private change(threshold: SanityThreshold, isRecovering: boolean, seconds = FALL_SECONDS): void {
    this.current = threshold
    const { cutoff, wow, echo } = SOUNDS[threshold]
    const params = [this.filter.frequency, this.wowDepth.gain, this.echo.gain] as const
    if (isRecovering) {
      recover(params[0], cutoff, true)
      recover(params[1], wow, false)
      recover(params[2], echo, false)
    } else {
      glideTo(params[0], cutoff, seconds)
      rampTo(params[1], wow, seconds)
      rampTo(params[2], echo, seconds)
    }

    this.whispers?.stop(Math.min(2, seconds * 2))
    this.whispers = null
    if (threshold === 'broken' || threshold === 'abyss') {
      const slot = threshold === 'abyss' ? 'sanity.whispers_panic' : 'sanity.whispers_mid'
      this.whispers = NativeSounds.start(slot, AudioEngine.bus.madnessBus)
    }

    if (threshold === 'broken') this.skips.start()
    else this.skips.stop()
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

export const SanityDistortion = SanityDistortionClass.getInstance()
