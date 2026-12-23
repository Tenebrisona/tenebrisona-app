import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { AppSettings } from '../shared/types/settings.types'

interface VolumeState {
  /** Volume of everything the app plays, from 0 to 1. */
  master: number
  /** Volume of the transformed voice, before the master. */
  voice: number
  setMaster: (master: number) => void
  setVoice: (voice: number) => void
}

export const useVolumeStore = create<VolumeState>((set) => ({
  master: DEFAULT_SETTINGS.masterVolume,
  voice: DEFAULT_SETTINGS.voiceVolume,
  setMaster: (master) => set({ master }),
  setVoice: (voice) => set({ voice })
}))

/** `chosen` wins over what is saved. */
export async function initVolume(chosen: Partial<AppSettings> = {}): Promise<void> {
  try {
    const { masterVolume, voiceVolume } = { ...(await window.api.getSettings()), ...chosen }
    useVolumeStore.setState({ master: masterVolume, voice: voiceVolume })
  } catch (error) {
    console.error('Could not load the volume', error)
  }
}

/** After the database is repaired. A volume chosen in the meantime wins: going back could be too loud. */
export async function recoverVolume(): Promise<void> {
  const { master, voice } = useVolumeStore.getState()
  const chosen = {
    ...(master !== DEFAULT_SETTINGS.masterVolume && { masterVolume: master }),
    ...(voice !== DEFAULT_SETTINGS.voiceVolume && { voiceVolume: voice })
  }
  await initVolume(chosen)
  if (Object.keys(chosen).length === 0) return
  try {
    await window.api.updateSettings(chosen)
  } catch (error) {
    console.error('Could not save the volume', error)
  }
}

/** The new volume stays in use even if it cannot be saved: going back could be too loud. */
export async function saveMasterVolume(master: number): Promise<void> {
  useVolumeStore.getState().setMaster(master)
  await window.api.updateSettings({ masterVolume: master })
}

/** As with the master, it stays in use even if it cannot be saved. */
export async function saveVoiceVolume(voice: number): Promise<void> {
  useVolumeStore.getState().setVoice(voice)
  await window.api.updateSettings({ voiceVolume: voice })
}
