import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { AppSettings } from '../shared/types/settings.types'
import type { DuckingSettings } from './ducking-sidechain'

const fromApp = (settings: AppSettings): DuckingSettings => ({
  enabled: settings.voiceDuckingEnabled,
  thresholdDb: settings.voiceDuckingThresholdDb,
  reductionDb: settings.voiceDuckingReductionDb
})

export const useVoiceDuckingStore = create<DuckingSettings>(() => fromApp(DEFAULT_SETTINGS))

export async function loadVoiceDucking(): Promise<void> {
  try {
    useVoiceDuckingStore.setState(fromApp(await window.api.getSettings()))
  } catch (error) {
    console.error('Could not load the voice ducking', error)
  }
}

/** It is heard at once, and stays in use even if it cannot be saved: the Keeper may be in the middle of a scene. */
export async function saveVoiceDucking(change: Partial<DuckingSettings>): Promise<void> {
  useVoiceDuckingStore.setState(change)
  const { enabled, thresholdDb, reductionDb } = change
  await window.api.updateSettings({
    ...(enabled !== undefined && { voiceDuckingEnabled: enabled }),
    ...(thresholdDb !== undefined && { voiceDuckingThresholdDb: thresholdDb }),
    ...(reductionDb !== undefined && { voiceDuckingReductionDb: reductionDb })
  })
}
