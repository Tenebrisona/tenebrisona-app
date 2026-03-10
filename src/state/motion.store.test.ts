import { afterEach, expect, it, vi } from 'vitest'
import { saveMotionPreference, selectIsReduced, useMotionStore } from './motion.store'

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['auto', true, true],
  ['auto', false, false],
  ['full', true, false],
  ['reduced', false, true]
] as const)('preference %s with system reduced %s', (preference, systemReduced, expected) => {
  expect(selectIsReduced({ preference, systemReduced })).toBe(expected)
})

it('takes the choice back when it cannot be saved', async () => {
  const updateSettings = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('disk'))
  vi.stubGlobal('window', { api: { updateSettings } })
  await saveMotionPreference('full')
  await expect(saveMotionPreference('reduced')).rejects.toThrow('disk')
  expect(useMotionStore.getState().preference).toBe('full')
})
