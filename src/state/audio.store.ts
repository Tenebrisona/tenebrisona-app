import { create } from 'zustand'
import type { Asset, Playlist } from '../shared/types/investigation.types'

export type SessionMode = 'prep' | 'live'

interface AudioState {
  assets: Asset[]
  assetsStatus: 'loading' | 'ready' | 'error'
  playlists: Playlist[]
  activePlaylist: Playlist | null
  sessionMode: SessionMode

  loadAssets: () => Promise<void>
  addAsset: (asset: Asset) => void
  updateAsset: (id: number, data: Partial<Asset>) => void
  removeAsset: (id: number) => void

  setPlaylists: (playlists: Playlist[]) => void
  setActivePlaylist: (playlist: Playlist | null) => void
  setSessionMode: (mode: SessionMode) => void
}

export const useAudioStore = create<AudioState>((set) => ({
  assets: [],
  assetsStatus: 'loading',
  playlists: [],
  activePlaylist: null,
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
  addAsset: (asset) => set((state) => ({ assets: [...state.assets, asset] })),
  updateAsset: (id, data) =>
    set((state) => ({ assets: state.assets.map((a) => (a.id === id ? { ...a, ...data } : a)) })),
  removeAsset: (id) => set((state) => ({ assets: state.assets.filter((a) => a.id !== id) })),

  setPlaylists: (playlists) => set({ playlists }),
  setActivePlaylist: (playlist) => set({ activePlaylist: playlist }),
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
