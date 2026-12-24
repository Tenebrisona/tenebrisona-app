import { create } from 'zustand'
import { StingerPools } from '../audio/StingerPools'
import { defaultBoutEffect } from '../shared/psychological'
import type { BoutEffect, BoutEffectUpdate, PsychologicalConfig, Stinger, StingerPoolId, StingerUpdate } from '../shared/psychological'
import { BOUT_KINDS } from '../shared/types/sanity.types'
import type { BoutKind } from '../shared/types/sanity.types'
import { useAudioStore } from './audio.store'

interface PsychologicalState extends PsychologicalConfig {
  /** Until it is ready, every bout has its default and every pool is empty. */
  status: 'loading' | 'ready' | 'error'
  load: () => Promise<void>
  /** These are heard at once. If one cannot be saved, goes back to what is saved, and rejects. */
  updateBout: (kind: BoutKind, change: BoutEffectUpdate) => Promise<void>
  updateStinger: (id: number, change: StingerUpdate) => Promise<void>
  /** The asset must already be in the store of the library. */
  addStinger: (poolId: StingerPoolId, assetId: number) => Promise<void>
  removeStinger: (id: number) => Promise<void>
  reset: (poolId: StingerPoolId | 'all') => Promise<void>
}

/** Saves asked for and not answered yet. Only the last answer says how the item is. */
const saving = new Map<BoutKind | number, number>()
const nextTurn = (key: BoutKind | number) => {
  const turn = (saving.get(key) ?? 0) + 1
  saving.set(key, turn)
  return turn
}

export const usePsychologicalStore = create<PsychologicalState>((set, get) => {
  const putBout = (bout: BoutEffect) => set(({ bouts }) => ({ bouts: bouts.map((old) => (old.kind === bout.kind ? bout : old)) }))
  const putStinger = (stinger: Stinger) =>
    set(({ stingers }) => ({ stingers: stingers.map((old) => (old.id === stinger.id ? stinger : old)) }))

  /** During a drag, only the newest change matters. */
  const save = async <T>(key: BoutKind | number, ask: () => Promise<T>, put: (saved: T) => void) => {
    const turn = nextTurn(key)
    try {
      const saved = await ask()
      if (saving.get(key) === turn) put(saved)
    } catch (error) {
      if (saving.get(key) === turn) await get().load()
      throw error
    }
  }

  return {
    bouts: BOUT_KINDS.map(defaultBoutEffect),
    stingers: [],
    status: 'loading',

    load: async () => {
      try {
        set({ ...(await window.api.getPsychologicalConfig()), status: 'ready' })
      } catch (error) {
        console.error('Could not load the psychological effects', error)
        set({ status: 'error' })
      }
    },

    updateBout: async (kind, change) => {
      putBout({ ...get().bouts.find((bout) => bout.kind === kind)!, ...change } as BoutEffect)
      await save(kind, () => window.api.updateBoutEffect(kind, change), putBout)
    },

    updateStinger: async (id, change) => {
      const current = get().stingers.find((stinger) => stinger.id === id)
      if (!current) return
      putStinger({ ...current, ...change })
      await save(id, () => window.api.updateStinger(id, change), putStinger)
    },

    addStinger: async (poolId, assetId) => {
      const stinger = await window.api.addStinger(poolId, assetId)
      set(({ stingers }) => (stingers.some(({ id }) => id === stinger.id) ? {} : { stingers: [...stingers, stinger] }))
    },

    removeStinger: async (id) => {
      await window.api.removeStinger(id)
      nextTurn(id)
      set(({ stingers }) => ({ stingers: stingers.filter((stinger) => stinger.id !== id) }))
    },

    reset: async (poolId) => {
      // What was asked before and is still on its way must not come back over the defaults
      const { stingers } = get()
      for (const kind of BOUT_KINDS) if (poolId === 'all' || poolId === kind) nextTurn(kind)
      for (const { id, pool_id } of stingers) if (poolId === 'all' || poolId === pool_id) nextTurn(id)
      const config = await window.api.resetPsychological(poolId)
      if (poolId === 'all') set(config)
      else {
        set((state) => ({
          bouts: state.bouts.map((bout) => (bout.kind === poolId ? config.bouts.find(({ kind }) => kind === poolId)! : bout)),
          stingers: state.stingers.filter(({ pool_id }) => pool_id !== poolId)
        }))
      }
    }
  }
})

usePsychologicalStore.subscribe((config) => StingerPools.configure(config, useAudioStore.getState().assets))

// The configuration comes with the library: when the app opens, and after the database is repaired
useAudioStore.subscribe((state, previous) => {
  if (state.assetsStatus === 'ready' && previous.assetsStatus !== 'ready') void usePsychologicalStore.getState().load()
  if (state.assets === previous.assets) return
  const { stingers } = usePsychologicalStore.getState()
  const ids = new Set(state.assets.map(({ id }) => id))
  // A file removed from the library leaves its pools, as in the database
  const left = state.assetsStatus === 'ready' ? stingers.filter(({ asset_id }) => ids.has(asset_id)) : stingers
  if (left.length < stingers.length) usePsychologicalStore.setState({ stingers: left })
  else StingerPools.configure(usePsychologicalStore.getState(), state.assets)
})
