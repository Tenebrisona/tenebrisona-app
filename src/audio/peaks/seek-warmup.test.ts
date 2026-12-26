import { expect, it, vi } from 'vitest'
import { NEW_ASSET } from '../../shared/testing/new-asset'
import type { Asset } from '../../shared/types/investigation.types'

const { opened, state } = vi.hoisted(() => ({ opened: [] as number[], state: { open: 0, most: 0 } }))
vi.mock('../AssetSource', () => ({ MAX_DECODED_SECONDS: 600 }))
vi.mock('./FileScan', () => ({
  FileScan: class {
    constructor() { state.most = Math.max(state.most, ++state.open) }
    async open(id: number) {
      opened.push(id)
      if (id === 2) throw new Error('unreadable')
      return 1
    }
    close() { state.open-- }
  }
}))
const { stopSeekWarmup, warmImported, warmSeekIndexes } = await import('./seek-warmup')

const asset = (id: number, changes: Partial<Asset> = {}) =>
  ({ ...NEW_ASSET, id, title: String(id), file_path: `${id}.mp3`, duration_ms: 3_600_000, missing_flag: 0, ...changes }) as Asset

it('reads each long MP3 or AAC once, one at a time, and goes on after one that cannot be read', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const assets = [
    asset(1), asset(2), asset(3, { duration_ms: null, file_path: 'c.AAC' }),
    asset(4, { duration_ms: 599_000 }), asset(5, { file_path: 'e.ogg' }), asset(6, { missing_flag: 1 }), asset(7, { file_path: null })
  ]
  warmSeekIndexes(assets)
  warmSeekIndexes(assets)
  await vi.waitFor(() => expect(opened).toEqual([1, 2, 3]))
  await vi.waitFor(() => expect(state).toEqual({ open: 0, most: 1 }))
  // Another file took its place
  warmSeekIndexes([asset(1, { file_path: 'other.mp3' })])
  await vi.waitFor(() => expect(opened).toEqual([1, 2, 3, 1]))
})

it('stops when the session is over, and reads the rest in the next one', async () => {
  opened.length = 0
  const assets = [asset(11), asset(12)]
  warmSeekIndexes(assets)
  stopSeekWarmup()
  await new Promise((resolve) => setTimeout(resolve))
  expect(opened).toEqual([11])
  expect(state.open).toBe(0)
  warmSeekIndexes(assets)
  await vi.waitFor(() => expect(opened).toEqual([11, 11, 12]))
  await vi.waitFor(() => expect(state).toEqual({ open: 0, most: 1 }))
})

it('goes on with what was imported when a session is over', async () => {
  opened.length = 0
  warmSeekIndexes([asset(21), asset(22)])
  warmImported(asset(23))
  stopSeekWarmup()
  await vi.waitFor(() => expect(opened).toEqual([21, 23]))
  await vi.waitFor(() => expect(state.open).toBe(0))

  // Also when it is the one that is being read
  warmImported(asset(24))
  stopSeekWarmup()
  expect(state.open).toBe(1)
  await vi.waitFor(() => expect(state.open).toBe(0))
  expect(opened).toEqual([21, 23, 24])
})
