import { create } from 'zustand'
import { NativeSounds } from '../audio/NativeSounds'
import { StingerPools } from '../audio/StingerPools'
import type { AppStingerId } from '../shared/app-stingers'
import type { RecordingId } from '../shared/native-recordings'
import { defaultNativeSound, NATIVE_SOUND_IDS } from '../shared/native-sounds'
import type { NativeSoundConfig, NativeSoundId, NativeSoundUpdate } from '../shared/native-sounds'
import type { Asset } from '../shared/types/investigation.types'
import type { PackExportResult, PackImportResult } from '../shared/types/ipc'
import { useAudioStore } from './audio.store'
// The app only opens this store, and both read their configuration with the library
import { usePsychologicalStore } from './psychological.store'
import { useVoicesStore } from './voices.store'

interface NativeSoundsState {
  /** Every slot, in the order of the screens. */
  configs: NativeSoundConfig[]
  /** Until it is ready, every slot has its default. */
  status: 'loading' | 'ready' | 'error'
  /** The slots whose sound of the app is a recording, and what the chase has for each terrain. */
  recordings: readonly RecordingId[]
  /** The stings that came with this copy of the app. */
  appStingers: readonly AppStingerId[]
  load: () => Promise<void>
  /** Heard at once. If it cannot be saved, goes back to what is saved, and rejects. */
  update: (id: NativeSoundId, change: NativeSoundUpdate) => Promise<void>
  reset: (ids: NativeSoundId | readonly NativeSoundId[]) => Promise<void>
  exportPack: () => Promise<PackExportResult>
  /** Null if the Keeper gave up. */
  importPack: () => Promise<PackImportResult | null>
}

/** Saves asked for and not answered yet, by slot. Only the last answer says how the slot is. */
const saving = new Map<NativeSoundId, number>()

const merge = (config: NativeSoundConfig, change: NativeSoundUpdate): NativeSoundConfig => {
  const next = { ...config, ...change, dsp_params: { ...config.dsp_params, ...change.dsp_params } }
  return next.custom_asset_id === null ? { ...next, mode: 'synthetic' } : next
}

/** Adds what is new, and brings the credit and the file of what was already there. */
function addToLibrary(brought: readonly Asset[]): void {
  const { assets, addAsset, updateAsset } = useAudioStore.getState()
  const known = new Set(assets.map(({ id }) => id))
  for (const asset of brought) {
    // One file may be in two slots
    if (!known.has(asset.id)) addAsset(asset)
    else updateAsset(asset.id, { credit: asset.credit, file_path: asset.file_path, file_size: asset.file_size, missing_flag: asset.missing_flag, is_native_only: asset.is_native_only })
    known.add(asset.id)
  }
}

export const useNativeSoundsStore = create<NativeSoundsState>((set, get) => {
  const put = (config: NativeSoundConfig) =>
    set(({ configs }) => ({ configs: configs.map((old) => (old.slot_id === config.slot_id ? config : old)) }))

  return {
    configs: NATIVE_SOUND_IDS.map(defaultNativeSound),
    status: 'loading',
    recordings: [],
    appStingers: [],

    load: async () => {
      try {
        const [configs, { slots, chases, stingers }] = await Promise.all([
          window.api.getNativeSounds(),
          // Without them there is still the synthesizer
          window.api.getNativeRecordings().catch((error: unknown) => {
            console.error('Could not list the recordings of the app', error)
            return { slots: [], chases: [], stingers: [] }
          })
        ])
        const recordings = [...slots, ...chases]
        NativeSounds.setRecordings(recordings)
        StingerPools.setAppStingers(stingers)
        set({ configs, recordings, appStingers: stingers, status: 'ready' })
      } catch (error) {
        console.error('Could not load the native sounds', error)
        set({ status: 'error' })
      }
    },

    update: async (id, change) => {
      put(merge(get().configs.find(({ slot_id }) => slot_id === id)!, change))
      const turn = (saving.get(id) ?? 0) + 1
      saving.set(id, turn)
      try {
        const saved = await window.api.updateNativeSound(id, change)
        if (saving.get(id) === turn) put(saved)
      } catch (error) {
        if (saving.get(id) === turn) await get().load()
        throw error
      }
    },

    reset: async (ids) => {
      const slots = new Set(typeof ids === 'string' ? [ids] : ids)
      // What was asked before and is still on its way must not come back over the defaults
      for (const slot of slots) saving.set(slot, (saving.get(slot) ?? 0) + 1)
      const saved = await window.api.resetNativeSounds([...slots])
      set(({ configs }) => ({
        configs: configs.map((old) => (slots.has(old.slot_id) ? saved.find(({ slot_id }) => slot_id === old.slot_id)! : old))
      }))
    },

    exportPack: async () => {
      // A voice is saved a moment after it changes
      await useVoicesStore.getState().flush()
      return window.api.exportPack()
    },

    importPack: async () => {
      const result = await window.api.importPack()
      if (!result) return null
      // First: the pools drop the files that are not in the library
      addToLibrary(result.assets)
      await Promise.all([get().load(), usePsychologicalStore.getState().load(), useVoicesStore.getState().load()])
      return result
    }
  }
})

/** A sound removed from the library gives its slots back to the app, as in the database. */
function withoutRemoved(configs: NativeSoundConfig[], assets: readonly Asset[]): NativeSoundConfig[] {
  const ids = new Set(assets.map(({ id }) => id))
  const isRemoved = ({ custom_asset_id }: NativeSoundConfig) => custom_asset_id !== null && !ids.has(custom_asset_id)
  return configs.some(isRemoved)
    ? configs.map((config) => (isRemoved(config) ? { ...config, mode: 'synthetic', custom_asset_id: null } : config))
    : configs
}

useNativeSoundsStore.subscribe(({ configs }) => NativeSounds.configure(configs, useAudioStore.getState().assets))

// The configuration comes with the library: when the app opens, and after the database is repaired
useAudioStore.subscribe((state, previous) => {
  if (state.assetsStatus === 'ready' && previous.assetsStatus !== 'ready') void useNativeSoundsStore.getState().load()
  if (state.assets === previous.assets) return
  const { configs } = useNativeSoundsStore.getState()
  const left = state.assetsStatus === 'ready' ? withoutRemoved(configs, state.assets) : configs
  if (left !== configs) useNativeSoundsStore.setState({ configs: left })
  else NativeSounds.configure(configs, state.assets)
})
