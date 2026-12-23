import { create } from 'zustand'

interface LibrarySettingsState {
  /** Null until it is read. */
  copyImports: boolean | null
  load: () => Promise<void>
  /** Goes back to what was saved, and rejects, if it cannot be saved: the next import obeys the database. */
  setCopyImports: (copy: boolean) => Promise<void>
}

export const useLibrarySettingsStore = create<LibrarySettingsState>((set, get) => ({
  copyImports: null,
  load: async () => {
    try {
      const { copyImportsToLibrary } = await window.api.getSettings()
      set({ copyImports: copyImportsToLibrary })
    } catch (error) {
      console.error('Could not load the library settings', error)
    }
  },
  setCopyImports: async (copy) => {
    const previous = get().copyImports
    set({ copyImports: copy })
    try {
      await window.api.updateSettings({ copyImportsToLibrary: copy })
    } catch (error) {
      set({ copyImports: previous })
      throw error
    }
  }
}))
