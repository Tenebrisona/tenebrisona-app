import { create } from 'zustand'
import type { Investigation, InvestigationSummary } from '../../shared/types/investigation.types'
import type { InvestigationInput } from '../../shared/types/ipc'
import type { ListFilters } from './investigation-list'

interface InvestigationState {
  investigations: InvestigationSummary[]
  activeInvestigation: Investigation | null
  /** Kept here so they survive a visit to an investigation. */
  filters: ListFilters

  setFilters: (change: Partial<ListFilters>) => void
  setInvestigations: (list: InvestigationSummary[]) => void
  setActive: (investigation: Investigation | null) => void
  addInvestigation: (investigation: InvestigationSummary) => void
  updateInvestigation: (id: number, data: Partial<Investigation>) => void
  removeInvestigation: (id: number) => void
}

export const useInvestigationStore = create<InvestigationState>((set) => ({
  investigations: [],
  activeInvestigation: null,
  filters: { query: '', type: 'all', archived: false, sort: 'newest' },

  setFilters: (change) => set((state) => ({ filters: { ...state.filters, ...change } })),
  setInvestigations: (list) => set({ investigations: list }),

  setActive: (investigation) => set({ activeInvestigation: investigation }),

  addInvestigation: (investigation) =>
    set((state) => ({ investigations: [investigation, ...state.investigations] })),

  updateInvestigation: (id, data) =>
    set((state) => ({
      investigations: state.investigations.map((inv) =>
        inv.id === id ? { ...inv, ...data } : inv
      ),
      activeInvestigation:
        state.activeInvestigation?.id === id
          ? { ...state.activeInvestigation, ...data }
          : state.activeInvestigation
    })),

  removeInvestigation: (id) =>
    set((state) => ({
      investigations: state.investigations.filter((inv) => inv.id !== id),
      activeInvestigation: state.activeInvestigation?.id === id ? null : state.activeInvestigation
    }))
}))

/** It changes on the screen only after the database has it. */
export async function saveInvestigation(id: number, data: Partial<InvestigationInput>): Promise<void> {
  await window.api.updateInvestigation(id, data)
  useInvestigationStore.getState().updateInvestigation(id, data)
}

/** For "last opened". Nothing else depends on it, so a failure only goes to the console. */
export function touchInvestigation(id: number): void {
  window.api.touchInvestigation(id).then(
    // As SQLite writes it
    () => useInvestigationStore.getState().updateInvestigation(id, { last_opened_at: new Date().toISOString().slice(0, 19).replace('T', ' ') }),
    (error: unknown) => console.error('Could not remember that it was opened', error)
  )
}
