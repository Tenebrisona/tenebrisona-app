import { useAudioStore } from '../../state/audio.store'
import type { SessionMode } from '../../state/audio.store'
import { useInvestigationStore } from '../investigations/investigation.store'
import { useSessionLogStore } from '../investigations/session-log.store'

/** Going live starts the session in the timeline, and going back ends it. */
export function changeSessionMode(mode: SessionMode): void {
  const { sessionMode, setSessionMode } = useAudioStore.getState()
  const { activeInvestigation } = useInvestigationStore.getState()
  if (mode === sessionMode || !activeInvestigation) return
  setSessionMode(mode)
  useSessionLogStore.getState().addEntry(activeInvestigation.id, mode === 'live' ? 'session_start' : 'session_end')
}
