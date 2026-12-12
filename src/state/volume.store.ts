import { create } from 'zustand'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { AppSettings } from '../shared/types/settings.types'
import { FULL_VOLUMES, NOTHING_MUTED, SUBMIX_CHANNELS } from './submix-rules'
import type { SubmixChannel, SubmixState } from './submix-rules'

export interface VolumeState extends SubmixState {
  /** Volume of everything the app plays, from 0 to 1. */
  master: number
  /** Volume of the transformed voice, before the master. */
  voice: number
  setMaster: (master: number) => void
  setVoice: (voice: number) => void
}

const SETTING_OF = { music: 'musicVolume', ambience: 'ambienceVolume', sfx: 'sfxVolume' } as const satisfies Record<SubmixChannel, keyof AppSettings>

export const useVolumeStore = create<VolumeState>((set) => ({
  master: DEFAULT_SETTINGS.masterVolume,
  voice: DEFAULT_SETTINGS.voiceVolume,
  volumes: FULL_VOLUMES,
  muted: NOTHING_MUTED,
  dialogueMode: false,
  setMaster: (master) => set({ master }),
  setVoice: (voice) => set({ voice })
}))

/** `chosen` wins over what is saved. */
export async function initVolume(chosen: Partial<AppSettings> = {}): Promise<void> {
  try {
    const { masterVolume, voiceVolume, musicVolume, ambienceVolume, sfxVolume } = { ...(await window.api.getSettings()), ...chosen }
    useVolumeStore.setState({ master: masterVolume, voice: voiceVolume, volumes: { music: musicVolume, ambience: ambienceVolume, sfx: sfxVolume } })
  } catch (error) {
    console.error('Could not load the volume', error)
  }
}

/** After the database is repaired. A volume chosen in the meantime wins: going back could be too loud. */
export async function recoverVolume(): Promise<void> {
  const { master, voice, volumes } = useVolumeStore.getState()
  const chosen: Partial<AppSettings> = {
    ...(master !== DEFAULT_SETTINGS.masterVolume && { masterVolume: master }),
    ...(voice !== DEFAULT_SETTINGS.voiceVolume && { voiceVolume: voice })
  }
  for (const channel of SUBMIX_CHANNELS) if (volumes[channel] !== FULL_VOLUMES[channel]) chosen[SETTING_OF[channel]] = volumes[channel]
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

/** As with the master, it stays in use even if it cannot be saved. */
export async function saveSubmixVolume(channel: SubmixChannel, volume: number): Promise<void> {
  useVolumeStore.setState(({ volumes }) => ({ volumes: { ...volumes, [channel]: volume } }))
  await window.api.updateSettings({ [SETTING_OF[channel]]: volume })
}

export function toggleSubmixMute(channel: SubmixChannel): void {
  useVolumeStore.setState(({ muted }) => ({ muted: { ...muted, [channel]: !muted[channel] } }))
}

export function toggleDialogueMode(): void {
  useVolumeStore.setState(({ dialogueMode }) => ({ dialogueMode: !dialogueMode }))
}

/** Every channel heard, at 100%. The dialogue mode has its own button, and stays as it is. */
export async function restoreSubmix(): Promise<void> {
  useVolumeStore.setState({ volumes: FULL_VOLUMES, muted: NOTHING_MUTED })
  await window.api.updateSettings({ musicVolume: 1, ambienceVolume: 1, sfxVolume: 1 })
}

/**
 * A mute and the dialogue mode are never saved, and last while one investigation is open: closing it, or
 * opening another, brings them back. Going from Preparo to Ao Vivo, or to the menu and back, keeps them.
 */
export function resetSubmixSession(): void {
  useVolumeStore.setState({ muted: NOTHING_MUTED, dialogueMode: false })
}
