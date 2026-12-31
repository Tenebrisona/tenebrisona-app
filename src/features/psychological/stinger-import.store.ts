import { create } from 'zustand'
import { subscribeLocale, t } from '../../shared/i18n'
import { MAX_STINGERS_PER_POOL, MAX_TRACKS_PER_BOUT } from '../../shared/psychological'
import type { StingerPoolId } from '../../shared/psychological'
import type { BoutKind } from '../../shared/types/sanity.types'
import { usePsychologicalStore } from '../../state/psychological.store'
import { importFile, ImportError } from '../native-sounds/import-file'

/** Where the files go: the stings of a bout or of a shock, or the musics of a bout. */
export type ImportPlace = StingerPoolId | `music:${BoutKind}`

export interface StingerReport {
  added: number
  /** Already in the same list. */
  repeated: number
  /** One sentence for each file that did not enter. */
  problems: string[]
}

interface StingerImportStore {
  progress: { place: ImportPlace; current: number; total: number } | null
  /** Of the last import. It waits for the Keeper, who may have closed the row. */
  report: (StingerReport & { place: ImportPlace }) | null
  /** One file at a time, and one batch at a time. */
  addFiles: (place: ImportPlace, files: File[]) => Promise<void>
  dismiss: () => void
}

/** What each kind of list needs to take a file. */
function listOf(place: ImportPlace) {
  const store = usePsychologicalStore.getState
  if (place.startsWith('music:')) {
    const kind = place.slice('music:'.length) as BoutKind
    return {
      type: 'music', max: MAX_TRACKS_PER_BOUT, fullText: 'psychological.musicFull',
      items: () => store().music.filter((track) => track.kind === kind),
      add: (assetId: number) => store().addTrack(kind, assetId)
    } as const
  }
  const poolId = place as StingerPoolId
  return {
    type: 'sfx', max: MAX_STINGERS_PER_POOL, fullText: 'psychological.full',
    items: () => store().stingers.filter(({ pool_id }) => pool_id === poolId),
    add: (assetId: number) => store().addStinger(poolId, assetId)
  } as const
}

export const useStingerImportStore = create<StingerImportStore>((set, get) => ({
  progress: null,
  report: null,

  addFiles: async (place, files) => {
    if (get().progress || files.length === 0) return
    const { type, max, fullText, items, add } = listOf(place)
    const report: StingerReport = { added: 0, repeated: 0, problems: [] }
    for (const [index, file] of files.entries()) {
      set({ progress: { place, current: index + 1, total: files.length }, report: null })
      if (items().length >= max) {
        report.problems.push(t(fullText, { max }))
        break
      }
      try {
        const assetId = await importFile(type, file)
        if (items().some(({ asset_id }) => asset_id === assetId)) {
          report.repeated++
          continue
        }
        await add(assetId)
        report.added++
      } catch (cause) {
        if (!(cause instanceof ImportError)) console.error('[Psychological]', cause)
        report.problems.push(cause instanceof ImportError ? cause.message : t('psychological.addFailed', { name: file.name }))
      }
    }
    set({ progress: null, report: { place, ...report } })
  },

  dismiss: () => set({ report: null })
}))

// The problems are ready text: they would stay in the old language
subscribeLocale(() => useStingerImportStore.getState().dismiss())
