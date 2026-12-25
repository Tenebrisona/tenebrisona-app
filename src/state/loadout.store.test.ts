import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useLoadoutStore } from './loadout.store'

const getInvestigationLoadout = vi.fn(async (id: number) => ({ asset_ids: [id, 2], voice_preset_ids: [id] }))
const setInvestigationSoundboard = vi.fn<(id: number, ids: number[]) => Promise<void>>()
const store = () => useLoadoutStore.getState()

beforeEach(() => {
  vi.stubGlobal('window', { api: { getInvestigationLoadout, setInvestigationSoundboard } })
  useLoadoutStore.setState({ investigationId: null, assetIds: [], voiceIds: [] })
  setInvestigationSoundboard.mockReset().mockResolvedValue()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('has the table of the last investigation asked for', async () => {
  const first = store().load(1)
  await store().load(5)
  await first
  expect(store()).toMatchObject({ investigationId: 5, assetIds: [5, 2], voiceIds: [5], status: 'ready' })
})

it('shows each change at once, and saves only the newest while one is on its way', async () => {
  await store().load(1)
  let finish = () => {}
  setInvestigationSoundboard.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
  const first = store().setSounds([1])
  await vi.waitFor(() => expect(setInvestigationSoundboard).toHaveBeenCalled())
  const saves = [first, store().setSounds([1, 3]), store().setSounds([3])]
  expect(store().assetIds).toEqual([3])
  finish()
  await Promise.all(saves)
  expect(setInvestigationSoundboard.mock.calls).toEqual([[1, [1]], [1, [3]]])
})

it('goes back to what was saved last, and rejects', async () => {
  await store().load(1)
  await store().setSounds([7])
  setInvestigationSoundboard.mockRejectedValueOnce(new Error('disk full'))
  await expect(store().setSounds([7, 8])).rejects.toThrow('disk full')
  expect(store().assetIds).toEqual([7])
})
