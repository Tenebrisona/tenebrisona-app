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

/** The sounds that are decoded into memory and play once. */
export function selectEffects(assets: readonly Asset[]): Asset[] {
  return assets.filter(({ type }) => type === 'sfx' || type === 'voice')
}

/** Changes only when an effect must be decoded again, and not with its volume, title or tags. */
export function clipsKey(assets: readonly Asset[]): string {
  return selectEffects(assets).map(({ id, type, start_ms, end_ms }) => `${id}:${type}:${start_ms}-${end_ms}`).join()
}

/** Volumes on their way to the database, by asset: what it has, and how many saves were asked for and answered. */
const savingVolumes = new Map<number, { confirmed: number; asked: number; answered: number }>()

export function currentVolume({ id, volume }: Asset): number {
  return useAudioStore.getState().assets.find((asset) => asset.id === id)?.volume ?? volume
}

/**
 * Applies the volume at once. If the newest one cannot be saved, goes back to the
 * last that was, and rejects. During a drag, only the newest matters.
 */
export async function saveAssetVolume(asset: Asset, volume: number): Promise<void> {
  const { id } = asset
  const { updateAsset } = useAudioStore.getState()
  const saving = savingVolumes.get(id) ?? { confirmed: currentVolume(asset), asked: 0, answered: 0 }
  savingVolumes.set(id, saving)
  const turn = ++saving.asked
  updateAsset(id, { volume })
  try {
    await window.api.updateAsset(id, { volume })
    saving.confirmed = volume
  } catch (error) {
    if (turn < saving.asked) return
    updateAsset(id, { volume: saving.confirmed })
    throw error
  } finally {
    if (++saving.answered === saving.asked) savingVolumes.delete(id)
  }
}
