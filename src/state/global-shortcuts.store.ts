import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { GlobalShortcutMode } from '../shared/types/settings.types'

interface GlobalShortcutsState {
  mode: GlobalShortcutMode
  /** Keeps the current mode if the settings cannot be read. */
  load: () => Promise<void>
  /** Goes back and rejects if it cannot be saved. */
  setMode: (mode: GlobalShortcutMode) => Promise<void>
}

export const useGlobalShortcutsStore = create<GlobalShortcutsState>((set, get) => ({
  mode: DEFAULT_SETTINGS.globalShortcuts,
  load: async () => {
    try {
      set({ mode: (await window.api.getSettings()).globalShortcuts })
    } catch (error) {
      console.error('Could not load the global shortcuts', error)
    }
  },
  setMode: async (mode) => {
    const previous = get().mode
    set({ mode })
    try {
      await window.api.updateSettings({ globalShortcuts: mode })
    } catch (error) {
      set({ mode: previous })
      throw error
    }
  }
}))
