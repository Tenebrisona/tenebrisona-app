import { create } from 'zustand'
import { subscribeLocale, t } from '../../shared/i18n'
import { MAX_STINGERS_PER_POOL } from '../../shared/psychological'
import type { StingerPoolId } from '../../shared/psychological'
import { usePsychologicalStore } from '../../state/psychological.store'
import { importFile, ImportError } from '../native-sounds/import-file'

export interface StingerReport {
  added: number
  /** Already in the same pool. */
  repeated: number
  /** One sentence for each file that did not enter. */
  problems: string[]
}

interface StingerImportStore {
  progress: { poolId: StingerPoolId; current: number; total: number } | null
  /** Of the last import. It waits for the Keeper, who may have closed the row. */
  report: (StingerReport & { poolId: StingerPoolId }) | null
  /** One file at a time, and one batch at a time. */
  addFiles: (poolId: StingerPoolId, files: File[]) => Promise<void>
  dismiss: () => void
}

const poolOf = (poolId: StingerPoolId) => usePsychologicalStore.getState().stingers.filter(({ pool_id }) => pool_id === poolId)

export const useStingerImportStore = create<StingerImportStore>((set, get) => ({
  progress: null,
  report: null,

  addFiles: async (poolId, files) => {
    if (get().progress || files.length === 0) return
    const report: StingerReport = { added: 0, repeated: 0, problems: [] }
    for (const [index, file] of files.entries()) {
      set({ progress: { poolId, current: index + 1, total: files.length }, report: null })
      if (poolOf(poolId).length >= MAX_STINGERS_PER_POOL) {
        report.problems.push(t('psychological.full', { max: MAX_STINGERS_PER_POOL }))
        break
      }
      try {
        const assetId = await importFile('sfx', file)
        if (poolOf(poolId).some(({ asset_id }) => asset_id === assetId)) {
          report.repeated++
          continue
        }
        await usePsychologicalStore.getState().addStinger(poolId, assetId)
        report.added++
      } catch (cause) {
        if (!(cause instanceof ImportError)) console.error('[Psychological]', cause)
        report.problems.push(cause instanceof ImportError ? cause.message : t('psychological.addFailed', { name: file.name }))
      }
    }
    set({ progress: null, report: { poolId, ...report } })
  },

  dismiss: () => set({ report: null })
}))

// The problems are ready text: they would stay in the old language
subscribeLocale(() => useStingerImportStore.getState().dismiss())
