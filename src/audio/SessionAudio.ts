import { BoutSounds } from './BoutSounds'
import { MythosScheduler } from './MythosScheduler'
import { PushSuspense } from './PushSuspense'
import { SanityDistortion } from './SanityDistortion'
import { VoiceModulator } from './VoiceModulator'
import type { MythosLevel, SanityThreshold } from '../shared/types/audio.types'
import type { Bout } from '../shared/types/sanity.types'

/** The part of the game's state that changes the sound. */
export interface SessionSoundState {
  threshold: SanityThreshold
  /** Someone is indefinitely insane. */
  isScarred: boolean
  /** Who is in a bout of madness now, by investigator. */
  bouts: ReadonlyMap<number, Bout>
  level: MythosLevel
  isVacuum: boolean
  isPushing: boolean
  lastPush: 'success' | 'fail' | null
}

/**
 * SessionAudio — the single way the session screen reaches the sound. Entering
 * applies the state of the game; leaving takes every effect of the session away,
 * so the rest of the app always plays clean.
 */
class SessionAudioClass {
  private static instance: SessionAudioClass
  private isActive = false
  private bouts: ReadonlyMap<number, Bout> = new Map()

  private constructor() {}

  static getInstance(): SessionAudioClass {
    if (!SessionAudioClass.instance) {
      SessionAudioClass.instance = new SessionAudioClass()
    }
    return SessionAudioClass.instance
  }

  enter(state: SessionSoundState): void {
    this.isActive = true
    // A bout is a burst: one that began before does not start over
    this.bouts = state.bouts
    this.apply(state)
  }

  /** `isUndo`: the state is back to what it was before a mistake. */
  apply(state: SessionSoundState, { isUndo = false } = {}): void {
    if (!this.isActive) return
    SanityDistortion.applyThreshold(state.threshold, isUndo)
    SanityDistortion.setScar(state.isScarred)
    MythosScheduler.apply(state)
    PushSuspense.apply(state)
    for (const id of this.bouts.keys()) {
      if (!state.bouts.has(id)) BoutSounds.end(id)
    }
    for (const [id, bout] of state.bouts) {
      if (!this.bouts.has(id)) BoutSounds.start(id, bout)
    }
    this.bouts = state.bouts
  }

  leave(): void {
    this.isActive = false
    SanityDistortion.suspend()
    MythosScheduler.suspend()
    PushSuspense.suspend()
    BoutSounds.suspend()
    VoiceModulator.stop()
  }
}

export const SessionAudio = SessionAudioClass.getInstance()
