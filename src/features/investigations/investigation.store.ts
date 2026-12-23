import { create } from 'zustand'
import type { Investigation, InvestigationSummary } from '../../shared/types/investigation.types'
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
