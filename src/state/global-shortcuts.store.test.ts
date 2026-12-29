import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import { useGlobalShortcutsStore } from './global-shortcuts.store'

const api = { getSettings: vi.fn(), updateSettings: vi.fn() }
const store = () => useGlobalShortcutsStore.getState()

beforeEach(() => {
  vi.stubGlobal('window', { api })
  api.getSettings.mockReset().mockResolvedValue({ ...DEFAULT_SETTINGS, globalShortcuts: 'alt-shift' })
  api.updateSettings.mockReset().mockResolvedValue(undefined)
  useGlobalShortcutsStore.setState(useGlobalShortcutsStore.getInitialState(), true)
})
afterEach(() => vi.unstubAllGlobals())

it('starts off, reads the saved mode, and goes back when a new one cannot be saved', async () => {
  expect(store().mode).toBe('off')
  await store().load()
  expect(store().mode).toBe('alt-shift')
  api.updateSettings.mockRejectedValueOnce(new Error('disk'))
  await expect(store().setMode('off')).rejects.toThrow('disk')
  expect(store().mode).toBe('alt-shift')
})
