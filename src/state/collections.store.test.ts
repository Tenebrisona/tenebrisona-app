import { beforeEach, expect, it, vi } from 'vitest'
import type { Collection } from '../shared/asset-metadata'
import { useCollectionsStore } from './collections.store'

const collection = (id: number, name: string): Collection => ({ id, name, investigation_id: null, created_at: '2026-01-01 00:00:00', asset_ids: [] })
const api = {
  getCollections: vi.fn(async () => [collection(2, 'Porão'), collection(1, 'Cais')]),
  createCollection: vi.fn(async () => collection(3, 'Altar')),
  updateCollection: vi.fn(async () => collection(1, 'Zona')),
  deleteCollection: vi.fn(async () => {})
}
const names = () => useCollectionsStore.getState().collections.map(({ name }) => name)

beforeEach(() => {
  vi.stubGlobal('window', { api })
  useCollectionsStore.setState({ collections: [] })
})

it('keeps the list in the order of the names through each change', async () => {
  const { load, create, update, remove } = useCollectionsStore.getState()
  await load()
  expect(names()).toEqual(['Cais', 'Porão'])
  await create({ name: 'Altar', investigation_id: null })
  expect(names()).toEqual(['Altar', 'Cais', 'Porão'])
  await update(1, { name: 'Zona' })
  expect(names()).toEqual(['Altar', 'Porão', 'Zona'])
  await remove(2)
  expect(names()).toEqual(['Altar', 'Zona'])
})

it('changes nothing when the database refuses', async () => {
  await useCollectionsStore.getState().load()
  api.deleteCollection.mockRejectedValueOnce(new Error('no'))
  await expect(useCollectionsStore.getState().remove(2)).rejects.toThrow()
  expect(names()).toEqual(['Cais', 'Porão'])
})
