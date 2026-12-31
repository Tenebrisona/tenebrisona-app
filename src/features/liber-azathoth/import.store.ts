import { create } from 'zustand'
import { MAX_DECODED_SECONDS } from '../../audio/AssetSource'
import { EffectTooLongError, readSeconds } from '../../audio/effect-limit'
import { warmImported } from '../../audio/peaks/seek-warmup'
import { AUDIO_MIME_TYPES } from '../../shared/local-audio'
import type { Asset } from '../../shared/types/investigation.types'
import { useAudioStore } from '../../state/audio.store'
import { useAnalysisStore } from './analysis.store'
import { isShortOnly } from './import-type'
import type { ImportType } from './import-type'
import { isEffect } from '../../shared/sounds'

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
  link: 'idle' | 'downloading' | 'missing_tool' | 'timed_out' | 'failed'
  /** One file at a time. It goes on when the library closes, and the report waits for the Keeper. */
  importFiles: (files: File[], type: ImportType) => Promise<void>
  /** Downloads, and then imports as any other file. False when nothing was downloaded. */
  importLink: (uri: string, type: ImportType) => Promise<boolean>
  cancelLink: () => Promise<void>
  dismiss: (part: keyof ImportReport) => void
}

/** A file to import, wherever it came from. */
interface Source {
  /** With its extension, for the messages. */
  name: string
  title: string
  path: () => string
  /** In milliseconds. Rejects when nobody can tell. */
  measure: () => Promise<number>
}

const empty = (): ImportReport => ({ added: [], repeated: [], tooLong: [], unsupported: [], failed: [] })

const isSupported = (name: string) => (/\.[^.]+$/.exec(name)?.[0].toLowerCase() ?? '') in AUDIO_MIME_TYPES

async function measureFile(file: File): Promise<number> {
  const url = URL.createObjectURL(file)
  try {
    return Math.round((await readSeconds(url)) * 1000)
  } finally {
    URL.revokeObjectURL(url)
  }
}

const sourceOf = (file: File): Source =>
  ({ name: file.name, title: file.name.replace(/\.[^.]+$/, ''), path: () => window.api.getPathForFile(file), measure: () => measureFile(file) })

async function importOne({ title, path, measure }: Source, type: ImportType): Promise<{ part: 'added' | 'repeated'; asset: Asset }> {
  const duration_ms = await measure().catch((cause: unknown) => {
    // Without it the app cannot tell that the file fits in the memory
    if (isShortOnly(type)) throw cause
    return null
  })
  if (isShortOnly(type) && duration_ms! > MAX_DECODED_SECONDS * 1000) throw new EffectTooLongError()
  const { asset, isNew } = await window.api.importAsset({ title, type, duration_ms, file_path: path() })
  const { assets, addAsset, updateAsset } = useAudioStore.getState()
  // What the file says of itself, or the Keeper wrote, is better than a guess
  const analyze = () => {
    if (!isEffect(asset.type) && asset.bpm === null && asset.key === null) useAnalysisStore.getState().enqueue(asset.id)
  }
  if (isNew) {
    addAsset(asset)
    warmImported(asset)
    analyze()
    return { part: 'added', asset }
  }
  const wasNativeOnly = assets.some(({ id, is_native_only }) => id === asset.id && is_native_only === 1)
  // Importing a missing sound again from where it was brings it back
  const { file_path, file_size, missing_flag, is_native_only } = asset
  updateAsset(asset.id, { file_path, file_size, missing_flag, is_native_only, ...(wasNativeOnly && { type: asset.type }) })
  if (!wasNativeOnly) return { part: 'repeated', asset }
  warmImported(asset)
  analyze()
  return { part: 'added', asset }
}

export const useImportStore = create<ImportStore>((set, get) => {
  const importAll = async (sources: Source[], type: ImportType) => {
    const report = empty()
    for (const [index, source] of sources.entries()) {
      set({ progress: { current: index + 1, total: sources.length }, report: empty() })
      if (!isSupported(source.name)) {
        report.unsupported.push(source.name)
        continue
      }
      try {
        const { part, asset } = await importOne(source, type)
        report[part].push(asset)
      } catch (cause) {
        if (cause instanceof EffectTooLongError) report.tooLong.push(source.name)
        else {
          console.error('[Library]', cause)
          report.failed.push(source.name)
        }
      }
    }
    set({ progress: null, report })
  }

  /** A download may end in the middle of another import. */
  const whenIdle = () => new Promise<void>((resolve) => {
    if (!get().progress) return resolve()
    const stop = useImportStore.subscribe(({ progress }) => {
      if (progress) return
      stop()
      resolve()
    })
  })

  return {
    progress: null,
    report: empty(),
    link: 'idle',

    importFiles: async (files, type) => {
      if (get().progress || files.length === 0) return
      await importAll(files.map(sourceOf), type)
    },

    importLink: async (uri, type) => {
      if (get().link === 'downloading') return false
      set({ link: 'downloading' })
      const result = await window.api.downloadAudio(uri).catch((cause: unknown) => {
        console.error('[Library]', cause)
        return { status: 'failed' } as const
      })
      if (result.status !== 'downloaded') {
        set({ link: result.status === 'canceled' ? 'idle' : result.status })
        return false
      }
      const { filePath, title, duration_ms } = result
      await whenIdle()
      set({ link: 'idle' })
      await importAll([{
        name: filePath.split(/[\\/]/).at(-1)!,
        title,
        path: () => filePath,
        measure: async () => {
          if (duration_ms === null) throw new Error('The site did not tell the duration')
          return duration_ms
        }
      }], type)
      return true
    },

    cancelLink: () => window.api.cancelDownload(),

    dismiss: (part) => set(({ report }) => ({ report: { ...report, [part]: [] } }))
  }
})
