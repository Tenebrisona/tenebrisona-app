import { create } from 'zustand'
import type { Asset } from '../shared/types/investigation.types'

export type SessionMode = 'prep' | 'live'

interface AudioState {
  assets: Asset[]
  assetsStatus: 'loading' | 'ready' | 'error'
  sessionMode: SessionMode

  loadAssets: () => Promise<void>
  /** Puts the sound where the database will list it the next time. */
  addAsset: (asset: Asset) => void
  updateAsset: (id: number, data: Partial<Asset>) => void
  removeAsset: (id: number) => void

  setSessionMode: (mode: SessionMode) => void
}

export const useAudioStore = create<AudioState>((set) => ({
  assets: [],
  assetsStatus: 'loading',
  sessionMode: 'prep',

  loadAssets: async () => {
    set({ assetsStatus: 'loading' })
    try {
      set({ assets: await window.api.getAllAssets(), assetsStatus: 'ready' })
    } catch (error) {
      console.error('Could not load the library', error)
      set({ assetsStatus: 'error' })
    }
  },
  addAsset: (asset) =>
    set(({ assets }) => {
      const next = assets.findIndex(({ title }) => title > asset.title)
      const at = next === -1 ? assets.length : next
      return { assets: [...assets.slice(0, at), asset, ...assets.slice(at)] }
    }),
  updateAsset: (id, data) =>
    set((state) => ({ assets: state.assets.map((a) => (a.id === id ? { ...a, ...data } : a)) })),
  removeAsset: (id) => set((state) => ({ assets: state.assets.filter((a) => a.id !== id) })),

  setSessionMode: (mode) => set({ sessionMode: mode })
}))

/** Applies the volume at once and takes it back if it could not be saved. */
export async function saveAssetVolume({ id, volume: previous }: Asset, volume: number): Promise<void> {
  const { updateAsset } = useAudioStore.getState()
  updateAsset(id, { volume })
  try {
    await window.api.updateAsset(id, { volume })
  } catch (error) {
    updateAsset(id, { volume: previous })
    throw error
  }
}
