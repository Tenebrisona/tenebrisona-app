import { create } from 'zustand'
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
  update: (id: number, data: SceneData) => Promise<void>
  remove: (id: number) => Promise<void>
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
    await window.api.updateScene(id, data)
    set((state) => ({ scenes: state.scenes.map((scene) => (scene.id === id ? { ...scene, ...data } : scene)) }))
  },

  remove: async (id) => {
    await window.api.deleteScene(id)
    set((state) => ({ scenes: state.scenes.filter((scene) => scene.id !== id) }))
  }
}))
