import { AudioEngine } from './AudioEngine'
import { glideTo, rampTo } from './ramp'
import type { SanityThreshold } from '../shared/types/audio.types'

const CHANGE_SECONDS = 1.5

const SETTINGS: Record<SanityThreshold, { cutoff: number; whisper: number }> = {
  normal: { cutoff: 20000, whisper: 0 },
  stressed: { cutoff: 4000, whisper: 0 },
  broken: { cutoff: 800, whisper: 0.2 },
  abyss: { cutoff: 200, whisper: 1 }
}

/**
 * SanityDistortion — modulates audio parameters based on the sanity threshold.
 *
 * Inserted on the ambientBus, in series:  ambientBus → filter → glitchGain
 * Whisper layer:                          whisperGain → madnessBus
 *
 * Thresholds (in points; the rule is in state/group-sanity.ts):
 *   normal   (50+)  — clean audio, filter wide open
 *   stressed (20-49) — lowpass rolloff (~4kHz)
 *   broken   (10-19)   — heavy lowpass (~800Hz) + oscillating gain (glitch)
 *   abyss    (<10)   — extreme lowpass (~200Hz) + whisper layer at full
 */
class SanityDistortionClass {
  private static instance: SanityDistortionClass
  private filter: BiquadFilterNode
  private glitchGain: GainNode
  private whisperGain: GainNode
  private current: SanityThreshold = 'normal'
  private glitchInterval: ReturnType<typeof setInterval> | null = null

  private constructor() {
    const ctx = AudioEngine.ctx

    this.filter = ctx.createBiquadFilter()
    this.filter.type = 'lowpass'
    this.filter.frequency.value = 20000
    this.filter.Q.value = 1

    this.whisperGain = ctx.createGain()
    this.whisperGain.gain.value = 0

    this.glitchGain = ctx.createGain()

    AudioEngine.insertEffect('ambientBus', this.filter)
    AudioEngine.insertEffect('ambientBus', this.glitchGain)
    this.whisperGain.connect(AudioEngine.bus.madnessBus)

    // Chromium puts a filter without input to sleep and loses the ramps of that time:
    // Sanity lost in silence would leave the next loop clean. This silent source keeps it awake.
    const awake = new ConstantSourceNode(ctx, { offset: 0 })
    awake.connect(this.filter)
    awake.start()
  }

  static getInstance(): SanityDistortionClass {
    if (!SanityDistortionClass.instance) {
      SanityDistortionClass.instance = new SanityDistortionClass()
    }
    return SanityDistortionClass.instance
  }

  applyThreshold(threshold: SanityThreshold): void {
    if (threshold === this.current) return
    this.current = threshold
    this.stopGlitch()

    const { cutoff, whisper } = SETTINGS[threshold]
    glideTo(this.filter.frequency, cutoff, CHANGE_SECONDS)
    rampTo(this.whisperGain.gain, whisper, CHANGE_SECONDS)
    if (threshold === 'broken') this.startGlitch()
  }

  /** Gives back the clean sound, when the session screen closes. */
  suspend(): void {
    this.applyThreshold('normal')
  }

  private startGlitch(): void {
    this.glitchInterval = setInterval(() => {
      const now = AudioEngine.ctx.currentTime
      const randomGain = 0.5 + Math.random() * 0.5
      this.glitchGain.gain.setTargetAtTime(randomGain, now, 0.05)
    }, 300 + Math.random() * 400)
  }

  private stopGlitch(): void {
    if (this.glitchInterval) {
      clearInterval(this.glitchInterval)
      this.glitchInterval = null
      const now = AudioEngine.ctx.currentTime
      this.glitchGain.gain.setTargetAtTime(1.0, now, 0.1)
    }
  }
}

export const SanityDistortion = SanityDistortionClass.getInstance()
