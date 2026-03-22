import { useAudioStore } from '../../state/audio.store'
import type { SessionMode } from '../../state/audio.store'
import { useInvestigationStore } from '../investigations/investigation.store'
import { useSessionLogStore } from '../investigations/session-log.store'
import { cancelScene } from '../soundboard/scene-player'

/** Going live starts the session in the timeline, and going back ends it. Either way, no scene goes on. */
export function changeSessionMode(mode: SessionMode): void {
  const { sessionMode, setSessionMode } = useAudioStore.getState()
  const { activeInvestigation } = useInvestigationStore.getState()
  if (mode === sessionMode || !activeInvestigation) return
  cancelScene()
  setSessionMode(mode)
  useSessionLogStore.getState().addEntry(activeInvestigation.id, mode === 'live' ? 'session_start' : 'session_end')
}
