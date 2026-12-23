import { MythosScheduler } from './MythosScheduler'
import { SanityDistortion } from './SanityDistortion'
import { VoiceModulator } from './VoiceModulator'
import type { MythosLevel, SanityThreshold } from '../shared/types/audio.types'

/** The part of the game's state that changes the sound. */
export interface SessionSoundState {
  threshold: SanityThreshold
  level: MythosLevel
  isVacuum: boolean
}

/**
 * SessionAudio — the single way the session screen reaches the sound. Entering
 * applies the state of the game; leaving takes every effect of the session away,
 * so the rest of the app always plays clean.
 */
class SessionAudioClass {
  private static instance: SessionAudioClass
  private isActive = false

  private constructor() {}

  static getInstance(): SessionAudioClass {
    if (!SessionAudioClass.instance) {
      SessionAudioClass.instance = new SessionAudioClass()
    }
    return SessionAudioClass.instance
  }

  enter(state: SessionSoundState): void {
    this.isActive = true
    this.apply(state)
  }

  apply({ threshold, level, isVacuum }: SessionSoundState): void {
    if (!this.isActive) return
    SanityDistortion.applyThreshold(threshold)
    MythosScheduler.apply({ level, isVacuum })
  }

  leave(): void {
    this.isActive = false
    SanityDistortion.suspend()
    MythosScheduler.suspend()
    VoiceModulator.stop()
  }
}

export const SessionAudio = SessionAudioClass.getInstance()
