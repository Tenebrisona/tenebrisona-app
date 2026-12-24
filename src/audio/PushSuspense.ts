import { AssetPlayer } from './AssetPlayer'
import { AudioEngine } from './AudioEngine'
import { BusGate } from './BusGate'
import { NativeSounds } from './NativeSounds'
import type { SoundHandle } from './sounds'

type EndingId = 'push.success_chord' | 'push.fail_impact'
type Resolution = 'success' | 'fail' | null

const AFTERMATH_MS = 5000
/** The heart is heard from its first beat, and not only when the music is gone. */
const HOLD_SECONDS = 0.4

/** PushSuspense — Forçar a Rolagem: a heart that speeds up until the dice stop. */
class PushSuspenseClass {
  private static instance: PushSuspenseClass
  private readonly music = new BusGate(['ambientBus', 'sfxBus'])
  private heart: SoundHandle | null = null
  private ending: { id: EndingId; sound: SoundHandle } | null = null
  private timers: ReturnType<typeof setTimeout>[] = []
  private readonly listeners = new Set<() => void>()

  private constructor() {
    AssetPlayer.onStopAll(() => this.cutEnding())
    NativeSounds.onChange((id) => {
      if (id !== this.ending?.id || NativeSounds.config(id).enabled) return
      // A sound that is off waits to be turned on again, and this one is over
      this.dropEnding()
      this.notify()
    })
  }

  static getInstance(): PushSuspenseClass {
    if (!PushSuspenseClass.instance) {
      PushSuspenseClass.instance = new PushSuspenseClass()
    }
    return PushSuspenseClass.instance
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Whether the end of a roll is still heard, or still holds the music down. */
  isEnding = (): boolean => this.ending !== null || this.timers.length > 0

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
    this.heart = NativeSounds.start('push.tension_loop', AudioEngine.bus.madnessBus)
    this.music.to(0.2, HOLD_SECONDS)
  }

  private resolve(result: Resolution): void {
    this.heart?.stop(result === 'fail' ? 0.03 : 2)
    this.heart = null
    if (result !== 'fail') {
      if (result === 'success') this.playEnding('push.success_chord')
      this.music.to(1, 4)
      return
    }
    this.music.to(0, 0.03)
    // The room is silent before the blow
    const silence = NativeSounds.param('push.fail_impact', 'silence_seconds') * 1000
    this.timers = [
      setTimeout(() => {
        this.playEnding('push.fail_impact')
      }, silence),
      setTimeout(() => {
        this.timers = []
        this.music.to(1, 6)
        this.notify()
      }, silence + AFTERMATH_MS)
    ]
    this.notify()
  }

  private playEnding(id: EndingId): void {
    // Turned off, it would never tell that it ended
    if (!NativeSounds.config(id).enabled) return
    const sound = NativeSounds.start(id, AudioEngine.bus.madnessBus, {
      onEnded: () => {
        if (this.ending?.sound !== sound) return
        this.ending = null
        this.notify()
      }
    })
    this.ending = { id, sound }
    this.notify()
  }

  private dropEnding(): void {
    this.ending?.sound.stop(0.3)
    this.ending = null
  }

  /** "Parar tudo". A file of the Keeper may be much longer than the chord or the blow. */
  private cutEnding(): void {
    if (this.heart || !this.isEnding()) return
    this.clear()
    this.music.to(1, 0.5)
  }

  private clear(): void {
    this.timers.forEach(clearTimeout)
    this.timers = []
    this.dropEnding()
    this.notify()
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener())
  }
}

export const PushSuspense = PushSuspenseClass.getInstance()
