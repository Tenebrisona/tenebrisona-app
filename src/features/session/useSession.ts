import { useEffect } from 'react'
import { SessionAudio } from '../../audio/SessionAudio'
import type { SessionSoundState } from '../../audio/SessionAudio'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { useMythosStore } from '../../state/mythos.store'
import { hasSonicScar } from '../../state/sanity-rules'
import { useSessionLogStore } from '../investigations/session-log.store'
import { groupEvents, tensionEvents } from './recorder'
import type { RecordedEvent } from './recorder'

function soundState(): SessionSoundState {
  const { investigators, groupThreshold } = useInvestigatorsStore.getState()
  const { level, isVacuum, isPushing, lastPush } = useMythosStore.getState()
  const alive = investigators.filter(({ status }) => status !== 'dead')
  return {
    threshold: groupThreshold,
    isScarred: alive.some(({ mind }) => hasSonicScar(mind)),
    bouts: new Map(alive.flatMap(({ id, mind: { phase } }) => (phase.name === 'bout' ? [[id, phase.bout] as const] : []))),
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
      for (const { type, payload } of events) useSessionLogStore.getState().addEntry(investigationId, type, payload)
    }
    SessionAudio.enter(soundState())
    const unsubscribe = [
      useInvestigatorsStore.subscribe((state, previous) => {
        SessionAudio.apply(soundState())
        record(groupEvents(previous, state))
      }),
      useMythosStore.subscribe((state, previous) => {
        SessionAudio.apply(soundState())
        record(tensionEvents(previous, state))
      })
    ]
    return () => {
      unsubscribe.forEach((stop) => stop())
      useMythosStore.getState().dispatch({ type: 'screen_left' })
      SessionAudio.leave()
      void useSessionLogStore.getState().flush()
    }
  }, [investigationId])
}
