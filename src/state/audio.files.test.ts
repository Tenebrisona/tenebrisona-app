import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Asset } from '../shared/types/investigation.types'
import type { TenebrisonaAPI } from '../shared/types/ipc'
import { useAudioStore } from './audio.store'

const asset = (id: number, missing_flag: 0 | 1 = 0) =>
  ({ id, title: `A${id}`, volume: 1, file_path: `C:/${id}.wav`, file_size: 10, missing_flag }) as Asset
const api = {
  getAllAssets: vi.fn<() => Promise<Asset[]>>(),
  checkAssetFiles: vi.fn<() => Promise<Asset[]>>(),
  onCoverFound: vi.fn<TenebrisonaAPI['onCoverFound']>()
}
const store = () => useAudioStore.getState()
const marks = () => store().assets.map(({ missing_flag }) => missing_flag)

beforeEach(() => {
  vi.stubGlobal('window', { api })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  api.getAllAssets.mockReset().mockResolvedValue([asset(1), asset(2)])
  api.checkAssetFiles.mockReset().mockResolvedValue([asset(1), asset(2, 1)])
  useAudioStore.setState(useAudioStore.getInitialState())
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('shows a cover that is found, leaving the other sounds as they were', async () => {
  await store().loadAssets()
  await store().loadAssets()
  expect(api.onCoverFound).toHaveBeenCalledTimes(1)
  const [, other] = store().assets
  const cover = { cover_file: 'a.png', cover_source: 'folder', cover_credit: null } as const
  api.onCoverFound.mock.calls[0][0]({ asset_id: 1, cover })
  expect(store().assets[0]).toMatchObject({ id: 1, volume: 1, ...cover })
  expect(store().assets[1]).toBe(other)
})

it('looks for the files after loading the library, without making the load wait', async () => {
  let answer!: (found: Asset[]) => void
  api.checkAssetFiles.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
  await store().loadAssets()
  expect(store().assetsStatus).toBe('ready')
  expect(marks()).toEqual([0, 0])

  // A second request joins the one under way
  const again = store().checkFiles()
  expect(api.checkAssetFiles).toHaveBeenCalledTimes(1)
  answer([asset(1), asset(2, 1)])
  await again
  expect(marks()).toEqual([0, 1])
})

it('takes only the state of the files from the answer', async () => {
  useAudioStore.setState({ assets: [{ ...asset(1), volume: 0.3 }, asset(2), asset(3)] })
  await store().checkFiles()
  expect(store().assets.map(({ id, volume, missing_flag }) => [id, volume, missing_flag])).toEqual([
    [1, 0.3, 0],
    [2, 1, 1],
    [3, 1, 0]
  ])
})

it('keeps the same list when no file moved, and the marks when the files cannot be checked', async () => {
  useAudioStore.setState({ assets: [asset(1), asset(2, 1)] })
  const before = store().assets
  await store().checkFiles()
  expect(store().assets).toBe(before)

  api.checkAssetFiles.mockRejectedValueOnce(new Error('disk'))
  await store().checkFiles()
  expect(store().assets).toBe(before)
})
