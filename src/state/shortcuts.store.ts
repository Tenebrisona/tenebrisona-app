import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { ShortcutMode } from '../shared/types/settings.types'

interface ShortcutsState {
  mode: ShortcutMode
  /** Keeps the current mode if the settings cannot be read. */
  load: () => Promise<void>
  /** Applies at once, and goes back and rejects if it cannot be saved. */
  setMode: (mode: ShortcutMode) => Promise<void>
}

export const useShortcutsStore = create<ShortcutsState>((set, get) => ({
  mode: DEFAULT_SETTINGS.singleKeyShortcuts,
  load: async () => {
    try {
      set({ mode: (await window.api.getSettings()).singleKeyShortcuts })
    } catch (error) {
      console.error('Could not load the shortcut settings', error)
    }
  },
  setMode: async (mode) => {
    const previous = get().mode
    set({ mode })
    try {
      await window.api.updateSettings({ singleKeyShortcuts: mode })
    } catch (error) {
      set({ mode: previous })
      throw error
    }
  }
}))
