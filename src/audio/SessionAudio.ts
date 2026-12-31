import { BoutSounds } from './BoutSounds'
import { ChaseAudio } from './ChaseAudio'
import { ContinuousScenePlayer } from './ContinuousScenePlayer'
import { DeathVigil } from './DeathVigil'
import { MythosScheduler } from './MythosScheduler'
import { PushSuspense } from './PushSuspense'
import { SanityDistortion } from './SanityDistortion'
import { ShockSounds } from './ShockSounds'
import { VoiceModulator } from './VoiceModulator'
import { startedBouts } from '../state/group-sanity'
import type { GroupBouts } from '../state/group-sanity'
import { NO_CHASE } from '../state/chase-rules'
import type { ChaseState } from '../state/chase-rules'
import type { SanityLoss } from '../state/loss-history'
import { newShock } from '../state/shock-rules'
import type { MythosLevel, SanityThreshold } from '../shared/types/audio.types'

/** The part of the game's state that changes the sound. */
export interface SessionSoundState extends GroupBouts {
  threshold: SanityThreshold
  /** Someone is indefinitely insane. */
  isScarred: boolean
  level: MythosLevel
  isVacuum: boolean
  isPushing: boolean
  lastPush: 'success' | 'fail' | null
  /** The history of losses. Each new one is a shock. */
  losses?: readonly SanityLoss[]
  /** Who is not at the table, by id: their losses are not heard. */
  away?: ReadonlySet<number>
  /** Who waits for a decision of the Keeper, by id. The tension lasts until it is made. */
  undecided?: ReadonlySet<number>
  /** The rounds that each one who is dying held, by id. */
  dying?: ReadonlyMap<number, number>
  dead?: ReadonlySet<number>
  /** Left out, there is no chase. */
  chase?: ChaseState
}

/**
 * SessionAudio — the single way the session screen reaches the sound. Entering
 * applies the state of the game; leaving takes every effect of the session away,
 * so the rest of the app always plays clean.
 */
class SessionAudioClass {
  private static instance: SessionAudioClass
  private isActive = false
  private last: GroupBouts & Pick<SessionSoundState, 'losses'> = { bouts: new Map(), silentBouts: new Set() }

  private constructor() {
    ContinuousScenePlayer.subscribe(() => MythosScheduler.setReplaced(ContinuousScenePlayer.replacesMythosLayers()))
  }

  static getInstance(): SessionAudioClass {
    if (!SessionAudioClass.instance) {
      SessionAudioClass.instance = new SessionAudioClass()
    }
    return SessionAudioClass.instance
  }

  enter(state: SessionSoundState): void {
    this.isActive = true
    // What happened before is not heard again: a bout goes on without its opening, and a loss has no shock
    this.last = { bouts: new Map(), silentBouts: new Set(state.bouts.keys()), losses: state.losses }
    this.apply(state)
  }

  /** `isUndo`: the state is back to what it was before a mistake. */
  apply(state: SessionSoundState, { isUndo = false } = {}): void {
    if (!this.isActive) return
    SanityDistortion.applyThreshold(state.threshold, isUndo)
    SanityDistortion.setScar(state.isScarred)
    ChaseAudio.apply(state.chase ?? NO_CHASE, state)
    // The end of a chase also ends the vacuum, and its blow must not come in with the slow return
    MythosScheduler.apply(state, ChaseAudio.isEnding())
    PushSuspense.apply(state)
    DeathVigil.apply({ dying: state.dying ?? new Map(), dead: state.dead ?? new Set() }, state.isVacuum)

    if (isUndo || state.isVacuum) ShockSounds.cut()
    const shock = newShock(this.last.losses ?? [], state.losses ?? [], state.away)
    if (shock && !isUndo && !state.isVacuum) ShockSounds.strike(shock)
    ShockSounds.wait(state.undecided ?? new Set(), isUndo)

    BoutSounds.hold(state.isVacuum)
    ContinuousScenePlayer.applySession(state)
    for (const id of this.last.bouts.keys()) {
      if (!state.bouts.has(id)) BoutSounds.end(id, { isCut: isUndo })
    }
    const started = startedBouts(this.last, state)
    for (const [id, { kind }] of state.bouts) {
      // The dead who come back are still in the same bout
      const before = this.last.bouts.get(id)
      // The tabletop may put a bout in the place of another
      if (before?.kind !== kind) BoutSounds.start(id, kind, { isResumed: !before && !started.has(id) })
    }
    this.last = state
  }

  leave(): void {
    this.isActive = false
    SanityDistortion.suspend()
    MythosScheduler.suspend()
    PushSuspense.suspend()
    DeathVigil.suspend()
    ChaseAudio.suspend()
    BoutSounds.suspend()
    ShockSounds.suspend()
    VoiceModulator.stop()
    ContinuousScenePlayer.leave()
  }
}

export const SessionAudio = SessionAudioClass.getInstance()
