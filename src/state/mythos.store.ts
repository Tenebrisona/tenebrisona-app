import { create } from 'zustand'
import { CALM, tensionReducer } from './mythos-rules'
import type { Tension, TensionEvent } from './mythos-rules'

interface MythosState extends Tension {
  dispatch: (event: TensionEvent) => void
}

export const useMythosStore = create<MythosState>((set) => ({
  ...CALM,
  dispatch: (event) => set((state) => tensionReducer(state, event))
}))
