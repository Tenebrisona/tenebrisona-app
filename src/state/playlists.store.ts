import { create } from 'zustand'
import type { Playlist } from '../shared/types/investigation.types'
import type { PlaylistUpdate } from '../shared/types/ipc'

interface PlaylistsState {
  /** Whose playlists these are; null before the first one is opened. */
  investigationId: number | null
  status: 'loading' | 'ready' | 'error'
  playlists: Playlist[]

  load: (investigationId: number) => Promise<void>
  /** The changes below reject if they could not be saved. */
  add: (data: PlaylistUpdate) => Promise<void>
  update: (id: number, data: PlaylistUpdate) => Promise<void>
  duplicate: (id: number) => Promise<void>
  remove: (id: number) => Promise<void>
  /** These two change at once, and go back if they could not be saved. */
  setInLive: (id: number, isShown: boolean) => Promise<void>
  swap: (id: number, otherId: number) => Promise<void>
  addItem: (playlistId: number, assetId: number) => Promise<void>
  removeItem: (playlistId: number, itemId: number) => Promise<void>
  /** These two change the order at once, and take it back if it could not be saved. `itemIds` has every item. */
  reorderItems: (playlistId: number, itemIds: number[]) => Promise<void>
  moveItem: (playlistId: number, itemId: number, step: -1 | 1) => Promise<void>
}

/** The list with one item swapped with its neighbour, or null when there is none. */
export function swapWithNeighbour<T>(items: readonly T[], index: number, step: -1 | 1): T[] | null {
  const other = index + step
  if (index < 0 || other < 0 || other >= items.length) return null
  const moved = [...items]
  ;[moved[index], moved[other]] = [moved[other], moved[index]]
  return moved
}

/** The list with two items in each other's place, and the positions that follow. Null when one is not there. */
export function swapById<T extends { id: number; position: number }>(items: readonly T[], id: number, otherId: number): T[] | null {
  const [from, to] = [id, otherId].map((wanted) => items.findIndex((item) => item.id === wanted))
  if (from < 0 || to < 0) return null
  const moved = [...items]
  ;[moved[from], moved[to]] = [moved[to], moved[from]]
  return moved.map((item, position) => ({ ...item, position }))
}

export const usePlaylistsStore = create<PlaylistsState>((set, get) => {
  const change = (id: number, edit: (playlist: Playlist) => Playlist) =>
    set((state) => ({ playlists: state.playlists.map((playlist) => (playlist.id === id ? edit(playlist) : playlist)) }))

  return {
    investigationId: null,
    status: 'loading',
    playlists: [],

    load: async (investigationId) => {
      set((state) => ({
        investigationId,
        status: 'loading',
        playlists: state.investigationId === investigationId ? state.playlists : []
      }))
      try {
        const playlists = await window.api.getPlaylists(investigationId)
        if (get().investigationId === investigationId) set({ playlists, status: 'ready' })
      } catch (error) {
        console.error('Could not load the playlists', error)
        if (get().investigationId === investigationId) set({ status: 'error' })
      }
    },

    add: async (data) => {
      const { investigationId } = get()
      if (investigationId === null) return
      const playlist = await window.api.createPlaylist({ investigation_id: investigationId, ...data })
      set((state) => ({ playlists: [...state.playlists, playlist] }))
    },

    update: async (id, data) => {
      await window.api.updatePlaylist(id, data)
      change(id, (playlist) => ({ ...playlist, ...data }))
    },

    duplicate: async (id) => {
      const copy = await window.api.duplicatePlaylist(id)
      if (get().investigationId === copy.investigation_id) set((state) => ({ playlists: [...state.playlists, copy] }))
    },

    setInLive: async (id, isShown) => {
      const show = (value: boolean) => change(id, (playlist) => ({ ...playlist, show_in_live: value ? 1 : 0 }))
      show(isShown)
      try {
        await window.api.setPlaylistInLive(id, isShown)
      } catch (error) {
        show(!isShown)
        throw error
      }
    },

    swap: async (id, otherId) => {
      const { investigationId, playlists: previous } = get()
      const playlists = swapById(previous, id, otherId)
      if (investigationId === null || !playlists) return
      set({ playlists })
      try {
        await window.api.reorderPlaylists(investigationId, playlists.map((playlist) => playlist.id))
      } catch (error) {
        if (get().investigationId === investigationId) set({ playlists: previous })
        throw error
      }
    },

    remove: async (id) => {
      await window.api.deletePlaylist(id)
      set((state) => ({ playlists: state.playlists.filter((playlist) => playlist.id !== id) }))
    },

    addItem: async (playlistId, assetId) => {
      const last = get().playlists.find(({ id }) => id === playlistId)?.items.at(-1)
      const item = await window.api.addPlaylistItem({
        playlist_id: playlistId,
        asset_id: assetId,
        position: last ? last.position + 1 : 0
      })
      change(playlistId, (playlist) => ({ ...playlist, items: [...playlist.items, item] }))
    },

    removeItem: async (playlistId, itemId) => {
      await window.api.removePlaylistItem(itemId)
      change(playlistId, (playlist) => ({ ...playlist, items: playlist.items.filter(({ id }) => id !== itemId) }))
    },

    reorderItems: async (playlistId, itemIds) => {
      const previous = get().playlists.find(({ id }) => id === playlistId)?.items ?? []
      const items = itemIds.flatMap((itemId) => previous.filter(({ id }) => id === itemId))
      change(playlistId, (playlist) => ({ ...playlist, items: items.map((item, position) => ({ ...item, position })) }))
      try {
        await window.api.reorderPlaylist(playlistId, itemIds)
      } catch (error) {
        change(playlistId, (playlist) => ({ ...playlist, items: previous }))
        throw error
      }
    },

    moveItem: async (playlistId, itemId, step) => {
      const previous = get().playlists.find(({ id }) => id === playlistId)?.items ?? []
      const items = swapWithNeighbour(previous, previous.findIndex(({ id }) => id === itemId), step)
      if (items) await get().reorderItems(playlistId, items.map(({ id }) => id))
    }
  }
})
