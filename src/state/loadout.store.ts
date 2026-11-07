import { create } from 'zustand'

/** What the Keeper chose for the table of the open investigation. The scope and the flags are in the investigation itself. */
interface LoadoutState {
  /** Whose these are; null before the first one is opened. */
  investigationId: number | null
  status: 'loading' | 'ready' | 'error'
  assetIds: number[]
  voiceIds: number[]

  load: (investigationId: number) => Promise<void>
  /** Both change at once, and go back and reject if they could not be saved. */
  setSounds: (assetIds: number[]) => Promise<void>
  setVoices: (voiceIds: number[]) => Promise<void>
}

export const useLoadoutStore = create<LoadoutState>((set, get) => {
  /** One save at a time and only the newest order, so that an old one never arrives last. */
  const saver = (key: 'assetIds' | 'voiceIds', save: (investigationId: number, ids: number[]) => Promise<void>) => {
    let turn = 0
    let saving: Promise<unknown> = Promise.resolve()
    let confirmed: { investigationId: number; ids: number[] } | null = null
    return async (ids: number[]) => {
      const { investigationId } = get()
      if (investigationId === null) return
      const mine = ++turn
      if (confirmed?.investigationId !== investigationId) confirmed = { investigationId, ids: get()[key] }
      set({ [key]: ids })
      const work = saving.then(async () => {
        if (mine !== turn && get().investigationId === investigationId) return
        try {
          await save(investigationId, ids)
          if (confirmed?.investigationId === investigationId) confirmed = { investigationId, ids }
        } catch (error) {
          if (mine === turn && get().investigationId === investigationId) set({ [key]: confirmed?.ids ?? [] })
          throw error
        }
      })
      saving = work.catch(() => {})
      return work
    }
  }

  return {
    investigationId: null,
    status: 'loading',
    assetIds: [],
    voiceIds: [],

    load: async (investigationId) => {
      if (get().investigationId !== investigationId) set({ investigationId, assetIds: [], voiceIds: [] })
      set({ status: 'loading' })
      try {
        const { asset_ids, voice_preset_ids } = await window.api.getInvestigationLoadout(investigationId)
        if (get().investigationId === investigationId) set({ assetIds: asset_ids, voiceIds: voice_preset_ids, status: 'ready' })
      } catch (error) {
        console.error('Could not load the sounds of the table', error)
        if (get().investigationId === investigationId) set({ status: 'error' })
      }
    },

    setSounds: saver('assetIds', (id, ids) => window.api.setInvestigationSoundboard(id, ids)),
    setVoices: saver('voiceIds', (id, ids) => window.api.setInvestigationVoices(id, ids))
  }
})
