import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import { initVolume, recoverVolume, resetSubmixSession, restoreSubmix, saveMasterVolume, saveSubmixVolume, saveVoiceVolume, toggleDialogueMode, toggleSubmixMute, useVolumeStore } from './volume.store'

const api = { getSettings: vi.fn(), updateSettings: vi.fn() }
const master = () => useVolumeStore.getState().master

beforeEach(() => {
  vi.stubGlobal('window', { api })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  api.getSettings.mockReset()
  api.updateSettings.mockReset().mockResolvedValue(undefined)
  useVolumeStore.setState(useVolumeStore.getInitialState())
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('starts with the saved volume, including silence', async () => {
  api.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, masterVolume: 0, voiceVolume: 2 })
  await initVolume()
  expect(master()).toBe(0)
  expect(useVolumeStore.getState().voice).toBe(2)
})

it('lets the app open with the default volume when the settings cannot be read', async () => {
  api.getSettings.mockRejectedValue(new Error('disk'))
  await initVolume()
  expect(master()).toBe(DEFAULT_SETTINGS.masterVolume)
})

it('keeps the chosen volume when it cannot be saved, and tells the screen', async () => {
  api.updateSettings.mockRejectedValue(new Error('disk'))
  await expect(saveMasterVolume(0.3)).rejects.toThrow('disk')
  expect(master()).toBe(0.3)
  expect(api.updateSettings).toHaveBeenCalledWith({ masterVolume: 0.3 })
})

it('reads the saved volume once the database is repaired', async () => {
  api.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, masterVolume: 0.4 })
  await recoverVolume()
  expect(master()).toBe(0.4)
})

it('keeps the volume of the voice apart from the general one', async () => {
  await saveVoiceVolume(3)
  expect(useVolumeStore.getState()).toMatchObject({ master: 1, voice: 3 })
  expect(api.updateSettings).toHaveBeenCalledWith({ voiceVolume: 3 })
})

it('never passes through the saved volume, which could be too loud, on the way to the chosen one', async () => {
  api.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, voiceVolume: 4 })
  useVolumeStore.setState({ master: 0.2 })
  const heard: number[] = []
  const stop = useVolumeStore.subscribe((state) => heard.push(state.master))
  await recoverVolume()
  stop()
  expect(new Set(heard)).toEqual(new Set([0.2]))
  expect(useVolumeStore.getState().voice).toBe(4)
})

it('keeps and saves the volume chosen while the database was broken', async () => {
  useVolumeStore.getState().setMaster(0.2)
  await recoverVolume()
  expect(master()).toBe(0.2)
  expect(api.updateSettings).toHaveBeenCalledWith({ masterVolume: 0.2 })
})

describe('the submix', () => {
  const SAVED = { ...DEFAULT_SETTINGS, musicVolume: 0.3, ambienceVolume: 0.6, sfxVolume: 0 }
  const submix = () => {
    const { volumes, muted, dialogueMode } = useVolumeStore.getState()
    return { volumes, muted, dialogueMode }
  }
  const OPEN = { volumes: { music: 1, ambience: 1, sfx: 1 }, muted: { music: false, ambience: false, sfx: false }, dialogueMode: false }

  it('starts with the saved volumes, and with nothing muted', async () => {
    api.getSettings.mockResolvedValue(SAVED)
    await initVolume()
    expect(submix()).toEqual({ ...OPEN, volumes: { music: 0.3, ambience: 0.6, sfx: 0 } })
  })

  it('saves only the volume that changed, and keeps it when it cannot be saved', async () => {
    await saveSubmixVolume('ambience', 0.5)
    expect(api.updateSettings).toHaveBeenLastCalledWith({ ambienceVolume: 0.5 })
    api.updateSettings.mockRejectedValue(new Error('disk'))
    await expect(saveSubmixVolume('music', 0.2)).rejects.toThrow('disk')
    expect(submix().volumes).toEqual({ music: 0.2, ambience: 0.5, sfx: 1 })
  })

  it('never saves a mute or the dialogue mode, and both end with the session, which keeps the volumes', async () => {
    await saveSubmixVolume('music', 0.4)
    api.updateSettings.mockClear()
    toggleSubmixMute('sfx')
    toggleDialogueMode()
    expect(submix()).toEqual({ volumes: { music: 0.4, ambience: 1, sfx: 1 }, muted: { ...OPEN.muted, sfx: true }, dialogueMode: true })
    resetSubmixSession()
    expect(submix()).toEqual({ ...OPEN, volumes: { music: 0.4, ambience: 1, sfx: 1 } })
    expect(api.updateSettings).not.toHaveBeenCalled()
  })

  it('goes back to the balance at once, and leaves the dialogue mode on', async () => {
    await saveSubmixVolume('music', 0.4)
    toggleSubmixMute('ambience')
    toggleDialogueMode()
    await restoreSubmix()
    expect(submix()).toEqual({ ...OPEN, dialogueMode: true })
    expect(api.updateSettings).toHaveBeenLastCalledWith({ musicVolume: 1, ambienceVolume: 1, sfxVolume: 1 })
  })

  it('keeps and saves what was chosen while the database was broken, and reads the rest', async () => {
    api.getSettings.mockResolvedValue(SAVED)
    api.updateSettings.mockRejectedValueOnce(new Error('disk'))
    await saveSubmixVolume('music', 0.1).catch(() => {})
    await recoverVolume()
    expect(submix().volumes).toEqual({ music: 0.1, ambience: 0.6, sfx: 0 })
    expect(api.updateSettings).toHaveBeenLastCalledWith({ musicVolume: 0.1 })
  })
})
