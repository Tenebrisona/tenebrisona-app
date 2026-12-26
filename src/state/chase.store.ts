import { create } from 'zustand'
import { chaseReducer, levelAfter, NO_CHASE } from './chase-rules'
import type { ChaseEvent, ChaseState } from './chase-rules'
import { useMythosStore } from './mythos.store'

interface ChaseStore extends ChaseState {
  dispatch: (event: ChaseEvent) => void
}

export const useChaseStore = create<ChaseStore>((set, get) => ({
  ...NO_CHASE,
  dispatch: (event) => {
    const level = levelAfter(get(), event)
    set((state) => chaseReducer(state, event))
    // After the end of the chase, whose sound is already under way
    if (level !== null) useMythosStore.getState().dispatch({ type: 'level_set', level })
  }
}))
