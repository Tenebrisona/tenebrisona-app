import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { AppSettings } from '../shared/types/settings.types'

const NAMES = ['tableSinkId', 'monitorSinkId', 'monitorVolume', 'monitorLiveVoice', 'micDeviceId'] as const
export type DeviceSettings = Pick<AppSettings, (typeof NAMES)[number]>

const pick = (settings: AppSettings) =>
  Object.fromEntries(NAMES.map((name) => [name, settings[name]])) as unknown as DeviceSettings

export interface AudioDevice {
  id: string
  /** As the system calls it. Empty when the system does not tell. */
  label: string
}

interface AudioDevicesState extends DeviceSettings {
  /** The ones of now, without the entry for the default of the system. */
  outputs: AudioDevice[]
  inputs: AudioDevice[]
  /** Chosen and not found: the default of the system takes its place until it comes back. A lost monitor is silent. */
  isTableLost: boolean
  isMonitorLost: boolean
  isMicLost: boolean
}

export const useAudioDevicesStore = create<AudioDevicesState>(() => ({
  ...pick(DEFAULT_SETTINGS),
  outputs: [],
  inputs: [],
  isTableLost: false,
  isMonitorLost: false,
  isMicLost: false
}))

/** Never rejects: without the settings, the default devices stay. */
export async function loadAudioDevices(): Promise<void> {
  try {
    useAudioDevicesStore.setState(pick(await window.api.getSettings()))
  } catch (error) {
    console.error('Could not load the audio devices', error)
  }
}

/** It is heard at once, and stays in use even if it cannot be saved: then it rejects. */
export async function saveAudioDevices(change: Partial<DeviceSettings>): Promise<void> {
  useAudioDevicesStore.setState(change)
  await window.api.updateSettings(change)
}
