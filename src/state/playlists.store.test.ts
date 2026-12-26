import { beforeEach, expect, it, vi } from 'vitest'
import { swapWithNeighbour, usePlaylistsStore } from './playlists.store'

const reorderPlaylist = vi.fn()
const getPlaylists = vi.fn()
vi.stubGlobal('window', { api: { reorderPlaylist, getPlaylists } })

const items = [1, 2, 3].map((id, position) => ({ id, playlist_id: 1, asset_id: id, position }))
const order = () => usePlaylistsStore.getState().playlists[0].items.map(({ id }) => id)

beforeEach(() => {
  reorderPlaylist.mockReset().mockResolvedValue(undefined)
  usePlaylistsStore.setState({ investigationId: 1, playlists: [{ id: 1, investigation_id: 1, name: 'A', mode: 'loop', show_in_live: 1, crossfade_ms: 3000, position: 0, items }] })
})

it('swaps neighbours, and does nothing at the ends', () => {
  expect(swapWithNeighbour(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
  expect(swapWithNeighbour(['a', 'b'], 0, -1)).toBeNull()
  expect(swapWithNeighbour(['a', 'b'], 1, 1)).toBeNull()
  expect(swapWithNeighbour(['a', 'b'], -1, 1)).toBeNull()
})

it('saves the new order, and takes it back when that fails', async () => {
  await usePlaylistsStore.getState().moveItem(1, 3, -1)
  expect(order()).toEqual([1, 3, 2])
  expect(reorderPlaylist).toHaveBeenCalledExactlyOnceWith(1, [1, 3, 2])
  reorderPlaylist.mockRejectedValueOnce(new Error('disk'))
  await expect(usePlaylistsStore.getState().moveItem(1, 3, -1)).rejects.toThrow('disk')
  expect(order()).toEqual([1, 3, 2])
})

it('saves a whole new order, and takes it back when that fails', async () => {
  await usePlaylistsStore.getState().reorderItems(1, [3, 1, 2])
  expect(order()).toEqual([3, 1, 2])
  expect(usePlaylistsStore.getState().playlists[0].items.map(({ position }) => position)).toEqual([0, 1, 2])
  expect(reorderPlaylist).toHaveBeenCalledExactlyOnceWith(1, [3, 1, 2])
  reorderPlaylist.mockRejectedValueOnce(new Error('disk'))
  await expect(usePlaylistsStore.getState().reorderItems(1, [2, 3, 1])).rejects.toThrow('disk')
  expect(order()).toEqual([3, 1, 2])
})

it('ignores the answer for an investigation that is no longer open', async () => {
  let answer: (playlists: unknown) => void = () => {}
  getPlaylists.mockReturnValueOnce(new Promise((resolve) => { answer = resolve })).mockResolvedValueOnce([])
  const { load } = usePlaylistsStore.getState()
  const slow = load(2)
  await load(3)
  answer([{ id: 9 }])
  await slow
  expect(usePlaylistsStore.getState()).toMatchObject({ investigationId: 3, status: 'ready', playlists: [] })
})
