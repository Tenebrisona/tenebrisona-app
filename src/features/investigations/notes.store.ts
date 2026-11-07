import { create } from 'zustand'
import { useInvestigationStore } from './investigation.store'

const TYPING_PAUSE_MS = 800
const RETRY_MS = 5000

/** What was written in the dossiers and is not in the database yet, by investigation. */
interface NotesState {
  drafts: Readonly<Record<number, string>>
  hasSaveError: boolean
  write: (investigationId: number, notes: string) => void
  /** Saves at once. Resolves to false if something could not be saved: it stays here, and is tried again. */
  flush: () => Promise<boolean>
  /** After it was deleted, or saved in another way. */
  forget: (investigationId: number) => void
}

export const useNotesStore = create<NotesState>((set, get) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<boolean> | null = null
  const later = (ms: number) => {
    clearTimeout(timer)
    timer = setTimeout(() => void get().flush(), ms)
  }

  const saveAll = async (): Promise<boolean> => {
    for (let next = Object.entries(get().drafts)[0]; next; next = Object.entries(get().drafts)[0]) {
      const [id, notes] = [Number(next[0]), next[1]]
      try {
        await window.api.updateInvestigation(id, { notes })
      } catch (error) {
        console.error('Could not save the dossier', error)
        // It was deleted during the save
        if (get().drafts[id] === undefined) continue
        set({ hasSaveError: true })
        later(RETRY_MS)
        return false
      }
      useInvestigationStore.getState().updateInvestigation(id, { notes })
      // What was written meanwhile goes in the next turn
      if (get().drafts[id] === notes) get().forget(id)
    }
    set({ hasSaveError: false })
    return true
  }

  return {
    drafts: {},
    hasSaveError: false,
    write: (id, notes) => {
      set(({ drafts }) => ({ drafts: { ...drafts, [id]: notes } }))
      later(TYPING_PAUSE_MS)
    },
    flush: () => {
      clearTimeout(timer)
      saving ??= saveAll().finally(() => {
        saving = null
      })
      return saving
    },
    forget: (id) => set(({ drafts }) => ({ drafts: Object.fromEntries(Object.entries(drafts).filter(([key]) => Number(key) !== id)) }))
  }
})
