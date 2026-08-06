import { create } from 'zustand'
import { assertEffectLength, EffectTooLongError } from '../../audio/effect-limit'
import { AUDIO_MIME_TYPES } from '../../shared/local-audio'
import type { Asset, AssetType } from '../../shared/types/investigation.types'
import { useAudioStore } from '../../state/audio.store'
import { useAnalysisStore } from './analysis.store'
import { isEffect } from './sounds'

export interface ImportReport {
  /** Also the files that were only for the sounds of the app until now. */
  added: Asset[]
  /** Files that were already in the library. */
  repeated: Asset[]
  /** File names, like the ones below. */
  tooLong: string[]
  unsupported: string[]
  failed: string[]
}

interface ImportStore {
  progress: { current: number; total: number } | null
  report: ImportReport
  /** One file at a time. It goes on when the library closes, and the report waits for the Keeper. */
  importFiles: (files: File[], type: AssetType) => Promise<void>
  dismiss: (part: keyof ImportReport) => void
}

const empty = (): ImportReport => ({ added: [], repeated: [], tooLong: [], unsupported: [], failed: [] })

const isSupported = (name: string) => (/\.[^.]+$/.exec(name)?.[0].toLowerCase() ?? '') in AUDIO_MIME_TYPES

async function assertFileFits(file: File): Promise<void> {
  const url = URL.createObjectURL(file)
  try {
    await assertEffectLength(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const useImportStore = create<ImportStore>((set, get) => ({
  progress: null,
  report: empty(),

  importFiles: async (files, type) => {
    if (get().progress || files.length === 0) return
    const report = empty()
    for (const [index, file] of files.entries()) {
      set({ progress: { current: index + 1, total: files.length }, report: empty() })
      if (!isSupported(file.name)) {
        report.unsupported.push(file.name)
        continue
      }
      try {
        if (isEffect(type)) await assertFileFits(file)
        const { asset, isNew } = await window.api.importAsset({
          title: file.name.replace(/\.[^.]+$/, ''),
          type,
          file_path: window.api.getPathForFile(file)
        })
        const { assets, addAsset, updateAsset } = useAudioStore.getState()
        if (isNew) {
          report.added.push(asset)
          addAsset(asset)
          if (!isEffect(asset.type)) useAnalysisStore.getState().enqueue(asset.id)
          continue
        }
        const wasNativeOnly = assets.some(({ id, is_native_only }) => id === asset.id && is_native_only === 1)
        // Importing a missing sound again from where it was brings it back
        const { file_path, file_size, missing_flag, is_native_only } = asset
        updateAsset(asset.id, { file_path, file_size, missing_flag, is_native_only })
        if (!wasNativeOnly) {
          report.repeated.push(asset)
          continue
        }
        // Until now it had the type that its slot asked for, and not one that the Keeper chose
        if (asset.type !== type) {
          await window.api.updateAsset(asset.id, { type })
          updateAsset(asset.id, { type })
        }
        report.added.push({ ...asset, type })
        if (!isEffect(type) && asset.bpm === null && asset.key === null) useAnalysisStore.getState().enqueue(asset.id)
      } catch (cause) {
        if (cause instanceof EffectTooLongError) report.tooLong.push(file.name)
        else {
          console.error('[Library]', cause)
          report.failed.push(file.name)
        }
      }
    }
    set({ progress: null, report })
  },

  dismiss: (part) => set(({ report }) => ({ report: { ...report, [part]: [] } }))
}))
