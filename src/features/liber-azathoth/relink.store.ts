import { create } from 'zustand'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { subscribeLocale, t } from '../../shared/i18n'
import type { RelinkFolderResult } from '../../shared/types/ipc'
import type { Asset } from '../../shared/types/investigation.types'
import { useAudioStore } from '../../state/audio.store'

interface RelinkStore {
  /** One search at a time: the sound being looked for, or a whole folder. */
  busy: number | 'folder' | null
  /** What the last search in a folder found. It waits for the Keeper. */
  summary: RelinkFolderResult | null
  error: string | null
  relinkOne: (id: number) => Promise<void>
  relinkFolder: () => Promise<void>
  closeSummary: () => void
  dismissError: () => void
}

/** All at once: one change for each of thousands of sounds would freeze the screen. */
function apply(relinked: Asset[]): void {
  const found = new Map(relinked.map((asset) => [asset.id, asset]))
  const changed: Asset[] = []
  useAudioStore.setState(({ assets }) => ({
    assets: assets.map((asset) => {
      const now = found.get(asset.id)
      if (!now) return asset
      // Only where the file is: a volume or a cut may be on its way to the database
      const next = { ...asset, file_path: now.file_path, file_size: now.file_size, missing_flag: now.missing_flag }
      changed.push(next)
      return next
    })
  }))
  // The Keeper may have chosen another file, so what was decoded of the old one is dropped
  changed.forEach((asset) => AssetPlayer.applyTrim(asset))
}

export const useRelinkStore = create<RelinkStore>((set, get) => ({
  busy: null,
  summary: null,
  error: null,

  relinkOne: async (id) => {
    if (get().busy !== null) return
    set({ busy: id, error: null })
    try {
      const result = await window.api.relinkAsset(id)
      if (result.status === 'relinked') apply([result.asset])
      else if (result.status === 'refused') set({ error: result.message })
    } catch (cause) {
      console.error('[Library]', cause)
      set({ error: t('library.relinkFailed') })
    } finally {
      set({ busy: null })
    }
  },

  relinkFolder: async () => {
    if (get().busy !== null) return
    set({ busy: 'folder', error: null, summary: null })
    try {
      const summary = await window.api.relinkAssetFolder()
      if (!summary) return
      apply(summary.relinked)
      // Some may have come back by themselves, and others may have gone
      await useAudioStore.getState().checkFiles()
      set({ summary })
    } catch (cause) {
      console.error('[Library]', cause)
      set({
        // The message of the main process, in either language
        error: /arquivos demais|too many files/i.test(String(cause))
          ? t('library.folderTooBig')
          : t('library.folderFailed')
      })
    } finally {
      set({ busy: null })
    }
  },

  closeSummary: () => set({ summary: null, error: null }),
  dismissError: () => set({ error: null })
}))

// The notice is ready text, part of it from the main process: it would stay in the old language
subscribeLocale(() => useRelinkStore.getState().dismissError())
