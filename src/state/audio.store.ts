import { create } from 'zustand'
import type { Asset } from '../shared/types/investigation.types'

export type SessionMode = 'prep' | 'live'

interface AudioState {
  assets: Asset[]
  assetsStatus: 'loading' | 'ready' | 'error'
  sessionMode: SessionMode

  /** Also starts looking for the files, without waiting for the answer. */
  loadAssets: () => Promise<void>
  /** Marks the sounds whose file is gone. Never rejects: without an answer, the marks stay as they were. */
  checkFiles: () => Promise<void>
  /** Puts the sound where the database will list it the next time. */
  addAsset: (asset: Asset) => void
  updateAsset: (id: number, data: Partial<Asset>) => void
  removeAsset: (id: number) => void

  setSessionMode: (mode: SessionMode) => void
}

/** One look at the files at a time: with thousands of them on a slow drive, it takes a while. */
let checking: Promise<void> | null = null

/** Covers are found while any screen is open, so this one lasts as long as the page. */
let isListening = false

/** Takes from `found` only where each file is, so that a change on its way to the database survives. */
function withFiles(assets: Asset[], found: Asset[]): Asset[] {
  const byId = new Map(found.map((asset) => [asset.id, asset]))
  let isSame = true
  const next = assets.map((asset) => {
    const now = byId.get(asset.id)
    if (!now || (now.missing_flag === asset.missing_flag && now.file_path === asset.file_path)) return asset
    isSame = false
    return { ...asset, missing_flag: now.missing_flag, file_path: now.file_path, file_size: now.file_size }
  })
  // The same list when nothing moved, so that nothing is drawn or decoded again
  return isSame ? assets : next
}

export const useAudioStore = create<AudioState>((set, get) => ({
  assets: [],
  assetsStatus: 'loading',
  sessionMode: 'prep',

  loadAssets: async () => {
    set({ assetsStatus: 'loading' })
    if (!isListening) {
      isListening = true
      window.api.onCoverFound(({ asset_id, cover }) => get().updateAsset(asset_id, cover))
    }
    try {
      set({ assets: await window.api.getAllAssets(), assetsStatus: 'ready' })
      void get().checkFiles()
    } catch (error) {
      console.error('Could not load the library', error)
      set({ assetsStatus: 'error' })
    }
  },
  checkFiles: () => {
    checking ??= (async () => {
      try {
        const found = await window.api.checkAssetFiles()
        set(({ assets }) => ({ assets: withFiles(assets, found) }))
      } catch (error) {
        console.error('Could not check the files of the library', error)
      } finally {
        checking = null
      }
    })()
    return checking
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

/** What the campaigns and the library show. The rest only serves the sounds of the app. */
export function selectLibrary(assets: readonly Asset[]): Asset[] {
  return assets.filter(({ is_native_only }) => is_native_only === 0)
}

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
