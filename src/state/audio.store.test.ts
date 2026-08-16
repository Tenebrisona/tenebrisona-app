import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Asset } from '../shared/types/investigation.types'
import { clipsKey, saveAssetVolume, selectEffects, useAudioStore } from './audio.store'

const asset = (id: number, volume = 1) => ({ id, title: `A${id}`, volume, tags: ['x'] }) as Asset
const api = {
  getAllAssets: vi.fn<() => Promise<Asset[]>>(),
  onCoverFound: vi.fn(),
  updateAsset: vi.fn<(id: number, data: Partial<Asset>) => Promise<void>>()
}
const store = () => useAudioStore.getState()
const volumes = () => store().assets.map(({ volume }) => volume)

beforeEach(() => {
  vi.stubGlobal('window', { api })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  api.getAllAssets.mockReset()
  api.updateAsset.mockReset().mockResolvedValue()
  useAudioStore.setState(useAudioStore.getInitialState())
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('shows that the library could not be read, keeps what it had, and recovers', async () => {
  store().addAsset(asset(1))
  api.getAllAssets.mockRejectedValueOnce(new Error('disk'))
  await store().loadAssets()
  expect(store()).toMatchObject({ assetsStatus: 'error', assets: [{ id: 1 }] })

  api.getAllAssets.mockResolvedValueOnce([asset(1), asset(2)])
  const loading = store().loadAssets()
  expect(store().assetsStatus).toBe('loading')
  await loading
  expect(store().assetsStatus).toBe('ready')
  expect(store().assets).toHaveLength(2)
})

it('puts a new sound in the order of the titles, after the ones with the same title', () => {
  const add = (id: number, title: string) => store().addAsset({ ...asset(id), title })
  add(1, 'Chuva')
  add(2, 'Vento')
  add(3, 'Grito')
  add(4, 'Chuva')
  add(5, 'Abismo')
  expect(store().assets.map(({ id }) => id)).toEqual([5, 1, 4, 3, 2])
})

it('changes one asset and leaves the others as the same objects', () => {
  const [first, second] = [asset(1), asset(2)]
  useAudioStore.setState({ assets: [first, second] })
  store().updateAsset(1, { title: 'Chuva' })
  expect(store().assets).toEqual([{ ...first, title: 'Chuva' }, second])
  expect(store().assets[1]).toBe(second)
  store().removeAsset(1)
  expect(store().assets).toEqual([second])
})

it('shows the new volume before it is saved, and sends nothing else', async () => {
  useAudioStore.setState({ assets: [asset(1), asset(2)] })
  const saving = saveAssetVolume(asset(1), 0)
  expect(volumes()).toEqual([0, 1])
  await saving
  expect(api.updateAsset.mock.calls).toEqual([[1, { volume: 0 }]])
})

it('takes the volume back when it cannot be saved, and tells the screen', async () => {
  useAudioStore.setState({ assets: [asset(1, 0.7), asset(2)] })
  api.updateAsset.mockRejectedValueOnce(new Error('disk'))
  await expect(saveAssetVolume(asset(1, 0.7), 0.2)).rejects.toThrow('disk')
  expect(volumes()).toEqual([0.7, 1])
})

it('goes back to the last volume that was saved, not to a step of the drag', async () => {
  useAudioStore.setState({ assets: [asset(1, 0.7)] })
  // Each step of a drag is saved before the answer to the last one
  const drag = (volume: number) => saveAssetVolume(store().assets[0], volume)
  api.updateAsset.mockResolvedValueOnce().mockRejectedValue(new Error('disk'))
  const results = await Promise.allSettled([drag(0.6), drag(0.5), drag(0.4)])
  expect(volumes()).toEqual([0.6])
  expect(results.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled', 'rejected'])

  await expect(drag(0.3)).rejects.toThrow('disk')
  expect(volumes()).toEqual([0.6])
})

it('keeps the newest volume when only an older step could not be saved', async () => {
  useAudioStore.setState({ assets: [asset(1, 0.7)] })
  api.updateAsset.mockRejectedValueOnce(new Error('disk'))
  await Promise.all([saveAssetVolume(store().assets[0], 0.5), saveAssetVolume(store().assets[0], 0.4)])
  expect(volumes()).toEqual([0.4])
})

it('loads the effects again only for a new one, another type or another cut', () => {
  const effect = { ...asset(1), type: 'sfx', start_ms: 0, end_ms: null } as Asset
  const music = { ...asset(2), type: 'music', start_ms: 0, end_ms: null } as Asset
  const key = clipsKey([effect, music])
  expect(clipsKey([{ ...effect, volume: 0.2, title: 'Porta', tags: [] }, { ...music, end_ms: 9 }])).toBe(key)
  const changes: Asset[][] = [
    [music], [effect, { ...music, type: 'voice' }], [{ ...effect, start_ms: 5 }], [{ ...effect, end_ms: 5 }], [{ ...effect, type: 'music' }]
  ]
  for (const assets of changes) expect(clipsKey(assets)).not.toBe(key)
  expect(selectEffects([effect, music])).toEqual([effect])
})
