import { create } from 'zustand'
import type { Collection, CollectionInput } from '../shared/asset-metadata'

/** The collections of sounds. Each change waits for the database, and rejects when it fails. */
interface CollectionsState {
  /** By name, as the database lists them. */
  collections: Collection[]
  load: () => Promise<void>
  create: (data: CollectionInput) => Promise<Collection>
  update: (id: number, data: Partial<CollectionInput>) => Promise<void>
  remove: (id: number) => Promise<void>
}

const sorted = (collections: Collection[]) => [...collections].sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id)

export const useCollectionsStore = create<CollectionsState>((set) => ({
  collections: [],
  load: async () => set({ collections: sorted(await window.api.getCollections()) }),
  create: async (data) => {
    const made = await window.api.createCollection(data)
    set(({ collections }) => ({ collections: sorted([...collections, made]) }))
    return made
  },
  update: async (id, data) => {
    const made = await window.api.updateCollection(id, data)
    set(({ collections }) => ({ collections: sorted(collections.map((one) => (one.id === id ? made : one))) }))
  },
  remove: async (id) => {
    await window.api.deleteCollection(id)
    set(({ collections }) => ({ collections: collections.filter((one) => one.id !== id) }))
  }
}))
