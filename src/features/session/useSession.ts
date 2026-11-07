import { useEffect } from 'react'
import { SessionAudio } from '../../audio/SessionAudio'
import type { SessionSoundState } from '../../audio/SessionAudio'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { useMythosStore } from '../../state/mythos.store'
import { activeBouts, awayIds, hasGroupScar, silentBouts, undecidedMinds } from '../../state/group-sanity'
import { createVttLink, publishSession } from '../../state/vtt-link'
import { useVttStore } from '../../state/vtt.store'
import { useSessionLogStore } from '../investigations/session-log.store'
import { groupEvents, tensionEvents } from './recorder'
import { playScene } from '../soundboard/scene-player'
import { stopEverything } from './stop-everything'
import { closeInterrupted } from './session-mode'
import type { RecordedEvent } from './recorder'

function soundState(): SessionSoundState {
  const { investigators, groupThreshold, losses } = useInvestigatorsStore.getState()
  const { level, isVacuum, isPushing, lastPush } = useMythosStore.getState()
  return {
    threshold: groupThreshold,
    isScarred: hasGroupScar(investigators),
    bouts: activeBouts(investigators),
    silentBouts: silentBouts(investigators),
    losses,
    away: awayIds(investigators),
    undecided: undecidedMinds(investigators),
    level,
    isVacuum,
    isPushing,
    lastPush
  }
}

/** Ties the state of the game to the sound and to the timeline while the session screen is open. */
export function useSession(investigationId: number): void {
  useEffect(() => {
    const record = (events: RecordedEvent[]) => {
      for (const { type, payload, at } of events) useSessionLogStore.getState().addEntry(investigationId, type, payload, at)
    }
    void closeInterrupted(investigationId)
    SessionAudio.enter(soundState())
    const unsubscribe = [
      useInvestigatorsStore.subscribe((state, previous) => {
        SessionAudio.apply(soundState(), { isUndo: state.lastUndone !== null && state.lastUndone !== previous.lastUndone })
        record(groupEvents(previous, state))
      }),
      useMythosStore.subscribe((state, previous) => {
        SessionAudio.apply(soundState())
        record(tensionEvents(previous, state))
      }),
      window.api.onVttEvent(createVttLink({
        playScene,
        stopAll: stopEverything,
        followsCombat: () => useVttStore.getState().autoCombatMythos
      })),
      publishSession(window.api.publishVttState)
    ]
    return () => {
      unsubscribe.forEach((stop) => stop())
      useMythosStore.getState().dispatch({ type: 'screen_left' })
      SessionAudio.leave()
      void useSessionLogStore.getState().flush()
    }
  }, [investigationId])
}
