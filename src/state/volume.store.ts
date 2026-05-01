import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'

interface VolumeState {
  /** Volume of everything the app plays, from 0 to 1. */
  master: number
  setMaster: (master: number) => void
}

export const useVolumeStore = create<VolumeState>((set) => ({
  master: DEFAULT_SETTINGS.masterVolume,
  setMaster: (master) => set({ master })
}))

export async function initVolume(): Promise<void> {
  try {
    useVolumeStore.getState().setMaster((await window.api.getSettings()).masterVolume)
  } catch (error) {
    console.error('Could not load the volume', error)
  }
}

/** After the database is repaired. A volume chosen in the meantime wins: going back could be too loud. */
export async function recoverVolume(): Promise<void> {
  const { master } = useVolumeStore.getState()
  if (master === DEFAULT_SETTINGS.masterVolume) return initVolume()
  try {
    await saveMasterVolume(master)
  } catch (error) {
    console.error('Could not save the volume', error)
  }
}

/** The new volume stays in use even if it cannot be saved: going back could be too loud. */
export async function saveMasterVolume(master: number): Promise<void> {
  useVolumeStore.getState().setMaster(master)
  await window.api.updateSettings({ masterVolume: master })
}
