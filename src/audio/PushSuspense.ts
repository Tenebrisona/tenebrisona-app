import { AudioEngine } from './AudioEngine'
import { BusGate } from './BusGate'
import { playFuneralBell, playImpact, playReliefChord, startHeartbeat } from './sounds'
import type { SoundHandle } from './sounds'

type Resolution = 'success' | 'fail' | null

const START_BPM = 62
const TOP_BPM = 170
/** Dice are rarely shaken for longer; after this the tension stays at the top. */
const RISE_SECONDS = 25
/** The room is silent before the blow. */
const SILENCE_MS = 900
const AFTERMATH_MS = 5000

/** PushSuspense — Forçar a Rolagem: a heart that speeds up until the dice stop. */
class PushSuspenseClass {
  private static instance: PushSuspenseClass
  private readonly music = new BusGate(['ambientBus', 'sfxBus'])
  private readonly heartGain = new GainNode(AudioEngine.ctx, { gain: 0 })
  private heart: SoundHandle | null = null
  private endings: SoundHandle[] = []
  private timers: ReturnType<typeof setTimeout>[] = []

  private constructor() {
    this.heartGain.connect(AudioEngine.bus.madnessBus)
  }

  static getInstance(): PushSuspenseClass {
    if (!PushSuspenseClass.instance) {
      PushSuspenseClass.instance = new PushSuspenseClass()
    }
    return PushSuspenseClass.instance
  }

  apply({ isPushing, lastPush }: { isPushing: boolean; lastPush: Resolution }): void {
    if (isPushing === (this.heart !== null)) return
    if (isPushing) this.hold()
    else this.resolve(lastPush)
  }

  suspend(): void {
    this.clear()
    this.heart?.stop(0.3)
    this.heart = null
    this.music.to(1, 0.5)
  }

  private hold(): void {
    this.clear()
    const heart = startHeartbeat(AudioEngine.ctx, this.heartGain, { bpm: START_BPM, breath: true })
    heart.setRate(TOP_BPM, RISE_SECONDS)
    this.heart = heart
    // Not rampTo: it would start from the volume where the last roll ended
    const { gain } = this.heartGain
    const now = AudioEngine.currentTime
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(0.35, now)
    gain.linearRampToValueAtTime(1, now + RISE_SECONDS)
    this.music.to(0.2, 1.5)
  }

  private resolve(result: Resolution): void {
    const { ctx, bus } = AudioEngine
    this.heart?.stop(result === 'fail' ? 0.03 : 2)
    this.heart = null
    if (result !== 'fail') {
      if (result === 'success') this.endings = [playReliefChord(ctx, bus.madnessBus)]
      this.music.to(1, 4)
      return
    }
    this.music.to(0, 0.03)
    this.timers = [
      setTimeout(() => {
        this.endings = [playImpact(ctx, bus.madnessBus), playFuneralBell(ctx, bus.madnessBus)]
      }, SILENCE_MS),
      setTimeout(() => this.music.to(1, 6), SILENCE_MS + AFTERMATH_MS)
    ]
  }

  private clear(): void {
    this.timers.forEach(clearTimeout)
    this.timers = []
    this.endings.forEach((sound) => sound.stop(0.3))
    this.endings = []
  }
}

export const PushSuspense = PushSuspenseClass.getInstance()
