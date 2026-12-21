import { create } from 'zustand'
import { useAudioStore } from '../../state/audio.store'
import type { SessionMode } from '../../state/audio.store'
import { useInvestigationStore } from '../investigations/investigation.store'
import { useSessionLogStore } from '../investigations/session-log.store'
import { VoiceModulator } from '../../audio/VoiceModulator'
import { cancelScene } from '../soundboard/scene-player'
import { isSessionOpen, readTimeline } from '../../shared/timeline'
import type { SessionEventType } from '../../shared/types/investigation.types'

/** Only the time counted in the timeline stops: the sound of the table goes on. */
export const usePauseStore = create(() => ({ isPaused: false }))

/** Saved at once: what says when the play stopped must survive a power cut. */
function mark(investigationId: number, type: SessionEventType): void {
  const { addEntry, flush } = useSessionLogStore.getState()
  addEntry(investigationId, type)
  void flush()
}

/** Going live starts the session in the timeline, and going back ends it. Either way, no scene goes on. */
export function changeSessionMode(mode: SessionMode): void {
  const { sessionMode, setSessionMode } = useAudioStore.getState()
  const { activeInvestigation } = useInvestigationStore.getState()
  if (mode === sessionMode || !activeInvestigation) return
  cancelScene()
  // Nothing in Ao Vivo would say that it is open, or close it
  if (mode === 'live' && activeInvestigation.live_voice_enabled === 0) VoiceModulator.stop()
  setSessionMode(mode)
  usePauseStore.setState({ isPaused: false })
  mark(activeInvestigation.id, mode === 'live' ? 'session_start' : 'session_end')
}

/** Only in Ao Vivo, and only when it changes something. */
export function setPaused(isPaused: boolean): void {
  const { activeInvestigation } = useInvestigationStore.getState()
  if (useAudioStore.getState().sessionMode !== 'live' || !activeInvestigation || usePauseStore.getState().isPaused === isPaused) return
  usePauseStore.setState({ isPaused })
  mark(activeInvestigation.id, isPaused ? 'session_pause' : 'session_resume')
}

export const togglePause = (): void => setPaused(!usePauseStore.getState().isPaused)

const closing = new Set<number>()

/**
 * Ends, at its last event, an Ao Vivo that the app never ended: a power cut or a
 * crash. Without it, what is done in Preparo now would count as time of play.
 */
export async function closeInterrupted(investigationId: number): Promise<void> {
  const isPreparing = () => useAudioStore.getState().sessionMode === 'prep'
  if (!isPreparing() || closing.has(investigationId)) return
  closing.add(investigationId)
  try {
    if (!(await useSessionLogStore.getState().flush())) return
    const events = readTimeline(await window.api.getSessionLog(investigationId))
    // Going live meanwhile writes a start, which already tells that the other one was cut
    if (!isPreparing() || !isSessionOpen(events)) return
    useSessionLogStore.getState().addEntry(investigationId, 'session_end', { interrupted: true }, events[events.length - 1].at)
    await useSessionLogStore.getState().flush()
  } catch (error) {
    console.error('[Session]', error)
  } finally {
    closing.delete(investigationId)
  }
}
