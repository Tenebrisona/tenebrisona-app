import { create } from 'zustand'
import { swapById } from './playlists.store'
import type { Scene } from '../shared/types/investigation.types'
import type { SceneData } from '../shared/types/ipc'

interface ScenesState {
  /** Whose scenes these are; null before the first investigation is opened. */
  investigationId: number | null
  status: 'loading' | 'ready' | 'error'
  scenes: Scene[]

  load: (investigationId: number) => Promise<void>
  /** The changes below reject if they could not be saved. */
  add: (data: SceneData) => Promise<void>
  update: (id: number, data: SceneData) => Promise<Scene>
  duplicate: (id: number) => Promise<void>
  remove: (id: number) => Promise<void>
  /** The database already took it out of the scenes. */
  forgetPlaylist: (playlistId: number) => void
  /** These two change at once, and go back if they could not be saved. */
  setInLive: (id: number, isShown: boolean) => Promise<void>
  /** Trades the places of two scenes, which may have others between them. */
  swap: (id: number, otherId: number) => Promise<void>
}

export const useScenesStore = create<ScenesState>((set, get) => ({
  investigationId: null,
  status: 'loading',
  scenes: [],

  load: async (investigationId) => {
    set((state) => ({
      investigationId,
      status: 'loading',
      scenes: state.investigationId === investigationId ? state.scenes : []
    }))
    try {
      const scenes = await window.api.getScenes(investigationId)
      if (get().investigationId === investigationId) set({ scenes, status: 'ready' })
    } catch (error) {
      console.error('Could not load the scenes', error)
      if (get().investigationId === investigationId) set({ status: 'error' })
    }
  },

  add: async (data) => {
    const { investigationId } = get()
    if (investigationId === null) return
    const scene = await window.api.createScene({ investigation_id: investigationId, ...data })
    set((state) => ({ scenes: [...state.scenes, scene] }))
  },

  update: async (id, data) => {
    const saved = await window.api.updateScene(id, data)
    set((state) => ({ scenes: state.scenes.map((scene) => (scene.id === id ? saved : scene)) }))
    return saved
  },

  duplicate: async (id) => {
    const copy = await window.api.duplicateScene(id)
    if (get().investigationId === copy.investigation_id) set((state) => ({ scenes: [...state.scenes, copy] }))
  },

  remove: async (id) => {
    await window.api.deleteScene(id)
    // The database already took the steps that went to it out of the sequences
    set((state) => ({
      scenes: state.scenes.filter((scene) => scene.id !== id).map((scene) => (
        scene.kind === 'sequential' ? { ...scene, steps: scene.steps.filter((step) => step.kind !== 'atmosphere' || step.scene_id !== id) } : scene
      ))
    }))
  },

  forgetPlaylist: (playlistId) =>
    set((state) => ({
      scenes: state.scenes.map((scene) => (scene.kind === 'continuous' && scene.playlist_id === playlistId ? { ...scene, playlist_id: null } : scene))
    })),

  setInLive: async (id, isShown) => {
    const show = (value: boolean) =>
      set((state) => ({ scenes: state.scenes.map((scene) => (scene.id === id ? { ...scene, show_in_live: value ? 1 : 0 } : scene)) }))
    show(isShown)
    try {
      await window.api.setSceneInLive(id, isShown)
    } catch (error) {
      show(!isShown)
      throw error
    }
  },

  swap: async (id, otherId) => {
    const { investigationId, scenes: previous } = get()
    const scenes = swapById(previous, id, otherId)
    if (investigationId === null || !scenes) return
    set({ scenes })
    try {
      await window.api.reorderScenes(investigationId, scenes.map((scene) => scene.id))
    } catch (error) {
      if (get().investigationId === investigationId) set({ scenes: previous })
      throw error
    }
  }
}))
