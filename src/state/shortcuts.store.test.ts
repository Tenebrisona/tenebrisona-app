import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import { useShortcutsStore } from './shortcuts.store'

const api = { getSettings: vi.fn(), updateSettings: vi.fn() }
const store = () => useShortcutsStore.getState()

beforeEach(() => {
  vi.stubGlobal('window', { api })
  api.getSettings.mockReset().mockResolvedValue({ ...DEFAULT_SETTINGS, singleKeyShortcuts: 'alt' })
  api.updateSettings.mockReset().mockResolvedValue(undefined)
  useShortcutsStore.setState(useShortcutsStore.getInitialState(), true)
})
afterEach(() => vi.unstubAllGlobals())

it('reads the saved mode, saves a new one and goes back when it cannot be saved', async () => {
  expect(store().mode).toBe('on')
  await store().load()
  expect(store().mode).toBe('alt')

  await store().setMode('off')
  expect(api.updateSettings).toHaveBeenCalledWith({ singleKeyShortcuts: 'off' })

  api.updateSettings.mockRejectedValueOnce(new Error('disk'))
  await expect(store().setMode('on')).rejects.toThrow('disk')
  expect(store().mode).toBe('off')
})
