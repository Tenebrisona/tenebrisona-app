import { useCallback, useEffect } from 'react'
import { useSessionLogStore } from './session-log.store'
import { useInvestigationStore } from './investigation.store'
import type { SessionEventType } from '../../shared/types/investigation.types'

/**
 * useSessionLog — provides log(eventType, payload?) helper for any feature.
 *
 * Events are saved to SQLite within 2 s or in batches of 10, when the screen that
 * uses this hook closes, and when the app closes (see save-everything.ts).
 */
export function useSessionLog() {
  const activeInvestigation = useInvestigationStore((s) => s.activeInvestigation)
  const addEntry = useSessionLogStore((s) => s.addEntry)

  const log = useCallback(
    (eventType: SessionEventType, payload?: object, at?: Date) => {
      if (!activeInvestigation) return
      addEntry(activeInvestigation.id, eventType, payload, at)
    },
    [activeInvestigation, addEntry]
  )

  useEffect(() => () => void useSessionLogStore.getState().flush(), [])

  return { log }
}
