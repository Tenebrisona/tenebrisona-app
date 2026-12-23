import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import { initVolume, recoverVolume, saveMasterVolume, useVolumeStore } from './volume.store'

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
  api.getSettings.mockResolvedValue({ masterVolume: 0 })
  await initVolume()
  expect(master()).toBe(0)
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
  api.getSettings.mockResolvedValue({ masterVolume: 0.4 })
  await recoverVolume()
  expect(master()).toBe(0.4)
})

it('keeps and saves the volume chosen while the database was broken', async () => {
  useVolumeStore.getState().setMaster(0.2)
  await recoverVolume()
  expect(master()).toBe(0.2)
  expect(api.updateSettings).toHaveBeenCalledWith({ masterVolume: 0.2 })
})
