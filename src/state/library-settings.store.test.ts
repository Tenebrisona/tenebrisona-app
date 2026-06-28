import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import { useLibrarySettingsStore } from './library-settings.store'

const api = { getSettings: vi.fn(), updateSettings: vi.fn() }
const store = () => useLibrarySettingsStore.getState()

beforeEach(() => {
  vi.stubGlobal('window', { api })
  api.getSettings.mockReset().mockResolvedValue({ ...DEFAULT_SETTINGS, copyImportsToLibrary: true })
  api.updateSettings.mockReset().mockResolvedValue(undefined)
  useLibrarySettingsStore.setState(useLibrarySettingsStore.getInitialState(), true)
})
afterEach(() => vi.unstubAllGlobals())

it('reads and saves the copy of imports, and goes back when it cannot be saved', async () => {
  expect(store().copyImports).toBeNull()
  await store().load()
  expect(store().copyImports).toBe(true)

  await store().setCopyImports(false)
  expect(api.updateSettings).toHaveBeenCalledWith({ copyImportsToLibrary: false })

  api.updateSettings.mockRejectedValueOnce(new Error('disk'))
  await expect(store().setCopyImports(true)).rejects.toThrow('disk')
  expect(store().copyImports).toBe(false)
})
