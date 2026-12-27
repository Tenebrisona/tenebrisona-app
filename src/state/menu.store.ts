import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { AppSettings } from '../shared/types/settings.types'

const NAMES = ['menuMusicEnabled', 'menuMusicVolume', 'uiSoundsEnabled', 'analogGrainEnabled', 'checkUpdatesOnOpen', 'lastInvestigationId'] as const
export type MenuSettings = Pick<AppSettings, (typeof NAMES)[number]>

const pick = (settings: AppSettings) =>
  Object.fromEntries(NAMES.map((name) => [name, settings[name]])) as unknown as MenuSettings

interface MenuState extends MenuSettings {
  /** Before it, `lastInvestigationId` is not known yet, and the music must not start. */
  isLoaded: boolean
  /** Keeps the current values if the settings cannot be read. */
  load: () => Promise<void>
  /** Applies at once, and stays in use even if it cannot be saved: then it rejects. */
  save: (change: Partial<MenuSettings>) => Promise<void>
}

/** What the main menu shows and plays. */
export const useMenuStore = create<MenuState>((set) => ({
  ...pick(DEFAULT_SETTINGS),
  isLoaded: false,
  load: async () => {
    try {
      set(pick(await window.api.getSettings()))
    } catch (error) {
      console.error('Could not load the settings of the menu', error)
    }
    set({ isLoaded: true })
  },
  save: async (change) => {
    set(change)
    await window.api.updateSettings(change)
  }
}))
