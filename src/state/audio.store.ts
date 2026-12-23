import { create } from 'zustand'
import type { Asset, Playlist } from '../shared/types/investigation.types'

export type SessionMode = 'prep' | 'live'

interface AudioState {
  assets: Asset[]
  playlists: Playlist[]
  activePlaylist: Playlist | null
  sessionMode: SessionMode

  setAssets: (assets: Asset[]) => void
  addAsset: (asset: Asset) => void
  updateAsset: (id: number, data: Partial<Asset>) => void
  removeAsset: (id: number) => void

  setPlaylists: (playlists: Playlist[]) => void
  setActivePlaylist: (playlist: Playlist | null) => void
  setSessionMode: (mode: SessionMode) => void
}

export const useAudioStore = create<AudioState>((set) => ({
  assets: [],
  playlists: [],
  activePlaylist: null,
  sessionMode: 'prep',

  setAssets: (assets) => set({ assets }),
  addAsset: (asset) => set((state) => ({ assets: [...state.assets, asset] })),
  updateAsset: (id, data) =>
    set((state) => ({ assets: state.assets.map((a) => (a.id === id ? { ...a, ...data } : a)) })),
  removeAsset: (id) => set((state) => ({ assets: state.assets.filter((a) => a.id !== id) })),

  setPlaylists: (playlists) => set({ playlists }),
  setActivePlaylist: (playlist) => set({ activePlaylist: playlist }),
  setSessionMode: (mode) => set({ sessionMode: mode })
}))
