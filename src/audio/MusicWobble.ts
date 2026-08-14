import { AudioEngine } from './AudioEngine'
import { rampTo } from './ramp'

const WOW_HZ = 1.1
const TREMOR_HZ = 6.3
const ATTACK_SECONDS = 0.05

/**
 * MusicWobble — the music loses its footing for a moment: it drifts out of tune and
 * trembles, then steadies itself. Two nodes of its own at the end of the ambient bus,
 * so it adds to whatever the Sanity of the group is doing to the music.
 */
class MusicWobbleClass {
  private static instance: MusicWobbleClass
  private readonly wow = new GainNode(AudioEngine.ctx, { gain: 0 })
  private readonly tremor = new GainNode(AudioEngine.ctx, { gain: 0 })
  /** Time of the context when the music is steady again, and how strong the wobble began. */
  private current = { endsAt: 0, strength: 0 }

  private constructor() {
    const { ctx } = AudioEngine
    const drift = new DelayNode(ctx, { delayTime: 0.012 })
    const level = new GainNode(ctx)
    const slow = new OscillatorNode(ctx, { frequency: WOW_HZ })
    const fast = new OscillatorNode(ctx, { frequency: TREMOR_HZ })
    slow.connect(this.wow).connect(drift.delayTime)
    fast.connect(this.tremor).connect(level.gain)
    slow.start()
    fast.start()
    drift.connect(level)
    AudioEngine.insertEffect('ambientBus', drift, level)
  }

  static getInstance(): MusicWobbleClass {
    if (!MusicWobbleClass.instance) {
      MusicWobbleClass.instance = new MusicWobbleClass()
    }
    return MusicWobbleClass.instance
  }

  /** `strength` goes from 0 to 1. A weak one does not cut short a strong one. */
  start(seconds: number, strength: number): void {
    if (seconds <= 0) return
    const now = AudioEngine.currentTime
    const isShaking = this.current.endsAt > now
    const endsAt = isShaking ? Math.max(this.current.endsAt, now + seconds) : now + seconds
    this.current = { endsAt, strength: isShaking ? Math.max(this.current.strength, strength) : strength }
    // At full strength, about 70 cents either way and a third of the volume
    for (const [{ gain }, most] of [[this.wow, 0.006], [this.tremor, 0.3]] as const) {
      const depth = most * this.current.strength
      rampTo(gain, depth, ATTACK_SECONDS)
      gain.setValueAtTime(depth, now + (endsAt - now) * 0.4)
      gain.linearRampToValueAtTime(0, endsAt)
    }
  }

  stop(seconds: number): void {
    this.current = { endsAt: 0, strength: 0 }
    rampTo(this.wow.gain, 0, seconds)
    rampTo(this.tremor.gain, 0, seconds)
  }
}

export const MusicWobble = MusicWobbleClass.getInstance()
