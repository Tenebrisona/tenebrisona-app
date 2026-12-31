import { create } from 'zustand'
import { t } from '../../shared/i18n'
import type { SessionLogInput } from '../../shared/types/ipc'
import type { SessionEventType } from '../../shared/types/investigation.types'

const BATCH_SIZE = 10
/** A crash or a power cut never takes more than this from the timeline. Events of one moment still go together. */
const SAVE_WITHIN_MS = 2000
/** The main process refuses larger batches. */
const MAX_BATCH = 200
const RETRY_DELAYS_MS = [1000, 5000, 15000, 30000]

interface SessionLogState {
  /** Events not yet confirmed by the database, oldest first. */
  pending: SessionLogInput[]
  /** Set while the last attempt to save failed; the events stay in `pending`. Called when shown, in the language of then. */
  saveError: (() => string) | null

  /** `at` is for what is only known to have happened later, as a sound that had to load first. */
  addEntry: (investigationId: number, eventType: SessionEventType, payload?: object, at?: Date) => void
  /** Saves every pending event. Resolves to false if some could not be saved. */
  flush: () => Promise<boolean>
  /** Drops the events of a deleted investigation: the database refuses them, and they would block the others. */
  forget: (investigationId: number) => void
}

const notSaved = () => t('investigations.eventsNotSaved')

let inFlight: Promise<boolean> | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
let failures = 0

export const useSessionLogStore = create<SessionLogState>((set, get) => {
  const savePending = async (): Promise<boolean> => {
    while (get().pending.length > 0) {
      const batch = get().pending.slice(0, MAX_BATCH)
      try {
        await window.api.logEvent(batch)
      } catch (cause) {
        console.error('[SessionLog] could not save events', cause)
        const delay = RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)]
        failures++
        set({ saveError: notSaved })
        retryTimer = setTimeout(() => void get().flush(), delay)
        return false
      }
      // Other events may have been added or forgotten during the await
      set((state) => ({ pending: state.pending.filter((entry) => !batch.includes(entry)) }))
    }
    failures = 0
    set({ saveError: null })
    return true
  }

  return {
    pending: [],
    saveError: null,

    addEntry: (investigationId, eventType, payload, at = new Date()) => {
      const entry: SessionLogInput = {
        investigation_id: investigationId,
        event_type: eventType,
        payload_json: payload ? JSON.stringify(payload) : null,
        // Taken here: events wait in memory before they are saved
        timestamp: at.toISOString()
      }
      set((state) => ({ pending: [...state.pending, entry] }))
      // While a save keeps failing, the retry timer sets the pace
      if (retryTimer !== null) return
      if (get().pending.length >= BATCH_SIZE) void get().flush()
      else saveTimer ??= setTimeout(() => void get().flush(), SAVE_WITHIN_MS)
    },

    forget: (investigationId) =>
      set((state) => ({ pending: state.pending.filter((entry) => entry.investigation_id !== investigationId) })),

    flush: () => {
      if (saveTimer !== null) clearTimeout(saveTimer)
      saveTimer = null
      if (inFlight) return inFlight
      if (retryTimer !== null) clearTimeout(retryTimer)
      retryTimer = null
      inFlight = savePending().finally(() => {
        inFlight = null
      })
      return inFlight
    }
  }
})
