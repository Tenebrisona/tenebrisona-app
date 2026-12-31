import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ComponentType } from 'react'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { NativeSoundPreview } from '../../audio/NativeSoundPreview'
import { NativeSounds } from '../../audio/NativeSounds'
import { PsychologicalPreview } from '../../audio/PsychologicalPreview'
import { StingerPools } from '../../audio/StingerPools'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Asset } from '../../shared/types/investigation.types'
import IndexTabs from '../../shared/ui/index-tabs/index-tabs'
import { selectLibrary, useAudioStore } from '../../state/audio.store'
import { useNativeSoundsStore } from '../../state/native-sounds.store'
import { usePsychologicalStore } from '../../state/psychological.store'
import NativeSoundsPage from '../native-sounds'
import type { EffectsPageProps, FileActions } from '../native-sounds/file-actions'
import { NATIVE_TAB_SLOTS, PSYCHOLOGICAL_TAB_SLOTS } from '../native-sounds/labels'
import PsychologicalPage from '../psychological'
import VoiceStudio from '../voice-studio'
import AssetEditorModal from './AssetEditorModal'
import LibraryPage from './LibraryPage'
import MissingEffectFiles from './MissingEffectFiles'
import RelinkSummaryModal from './RelinkSummaryModal'
import RemoveAssetModal from './RemoveAssetModal'
import { useAnalysisStore } from './analysis.store'
import { useRelinkStore } from './relink.store'
import './library.css'
import './relink.css'
import './tabs.css'

type TabId = 'library' | 'psychological' | 'native' | 'voices'

const TABS: {
  id: TabId
  label: 'library.tabs' | 'psychological.title' | 'library.tabNative' | 'library.tabVoices'
  Page: ComponentType<EffectsPageProps & { showsMissing: boolean }>
}[] = [
  { id: 'library', label: 'library.tabs', Page: LibraryPage },
  { id: 'psychological', label: 'psychological.title', Page: PsychologicalPage },
  { id: 'native', label: 'library.tabNative', Page: NativeSoundsPage },
  { id: 'voices', label: 'library.tabVoices', Page: VoiceStudio }
]

/** The sounds that an effect uses and whose file is gone. */
function useMissingInEffects(): Asset[] {
  const assets = useAudioStore((s) => s.assets)
  const configs = useNativeSoundsStore((s) => s.configs)
  const stingers = usePsychologicalStore((s) => s.stingers)
  const music = usePsychologicalStore((s) => s.music)
  return useMemo(() => {
    const used = new Set([
      ...configs.flatMap(({ mode, custom_asset_id }) => (mode === 'custom' ? [custom_asset_id] : [])),
      ...[...stingers, ...music].map(({ asset_id }) => asset_id)
    ])
    return assets.filter(({ id, missing_flag }) => missing_flag === 1 && used.has(id))
  }, [assets, configs, stingers, music])
}

/** Liber Azathoth — every sound of the app: the ones that the Keeper brings, the ones that it makes, and the voices. */
export default function LiberAzathoth({ showsMissing }: { showsMissing: boolean }) {
  useLocale()
  const [tab, setTab] = useState<TabId>('library')
  /** Only for the first look: after another tab, the library opens as usual. */
  const [startsAtMissing, setStartsAtMissing] = useState(showsMissing)
  /** Where the open page says its count, beside the tabs. */
  const [status, setStatus] = useState<HTMLElement | null>(null)
  const nativeProblems = useSyncExternalStore(NativeSounds.subscribeProblems, NativeSounds.getProblems)
  const stingerProblems = useSyncExternalStore(StingerPools.subscribeProblems, StingerPools.getProblems)
  const { busy, summary, error, relinkOne, relinkFolder, closeSummary, dismissError } = useRelinkStore()
  const [editing, setEditing] = useState<Asset | null>(null)
  const [removing, setRemoving] = useState<{ asset: Asset; onRemoved: () => void } | null>(null)
  const afterRemoval = useRef<(() => void) | null>(null)
  const missing = useMissingInEffects()
  const { Page } = TABS.find(({ id }) => id === tab)!
  const isEffectsTab = tab === 'psychological' || tab === 'native'

  const isBoutMusicMissing = usePsychologicalStore(({ music }) => missing.some(({ id }) => music.some(({ asset_id }) => asset_id === id)))
  const isLibrarySoundMissing = useAudioStore((s) => selectLibrary(s.assets).some(({ missing_flag }) => missing_flag === 1))

  const hasProblem: Partial<Record<TabId, boolean>> = {
    library: isLibrarySoundMissing,
    psychological: stingerProblems.size > 0 || isBoutMusicMissing || PSYCHOLOGICAL_TAB_SLOTS.some((id) => nativeProblems.has(id)),
    native: NATIVE_TAB_SLOTS.some((id) => nativeProblems.has(id))
  }

  const fileActions = useMemo((): FileActions => {
    const stopPreviews = () => {
      NativeSoundPreview.stop()
      PsychologicalPreview.stop()
    }
    return {
      stopPreviews,
      onEdit: (asset) => {
        stopPreviews()
        setEditing(asset)
      },
      onRemove: (asset, onRemoved) => {
        stopPreviews()
        setRemoving({ asset, onRemoved })
      },
      onRelink: ({ id }) => relinkOne(id),
      isRelinking: busy !== null
    }
  }, [busy, relinkOne])

  const remove = async ({ asset: { id }, onRemoved }: NonNullable<typeof removing>) => {
    await window.api.deleteAsset(id)
    AssetPlayer.forget(id)
    useAnalysisStore.getState().cancel(id)
    useAudioStore.getState().removeAsset(id)
    afterRemoval.current = onRemoved
  }

  // Until the dialog is closed, nothing outside of it can take the focus
  useEffect(() => {
    if (removing) return
    afterRemoval.current?.()
    afterRemoval.current = null
  }, [removing])

  const openTab = (next: TabId) => {
    // What went wrong with a file in one tab says nothing in another
    dismissError()
    setStartsAtMissing(false)
    setTab(next)
  }

  const focusTab = () => document.getElementById(`liber-tab-${tab}`)?.focus()

  return (
    <div className="feature-library">
      <header className="has-rule">
        <h2>Liber Azathoth</h2>
        <IndexTabs
          name="liber"
          className="liber-tabs"
          label="Liber Azathoth"
          tabs={TABS.map(({ id, label }) => ({ id, label: t(label), warning: hasProblem[id] ? t('library.tabWarning') : null }))}
          open={tab}
          onOpen={openTab}
        />
        <div className="liber-status" ref={setStatus} />
      </header>
      <div id="liber-tabpanel" className="liber-page" role="tabpanel" aria-labelledby={`liber-tab-${tab}`} tabIndex={-1}>
        <Page
          status={status}
          showsMissing={startsAtMissing}
          fileActions={fileActions}
          notice={isEffectsTab && (
            <MissingEffectFiles
              count={missing.length}
              isBusy={busy !== null}
              isSearching={busy === 'folder'}
              error={summary ? null : error}
              onFindFolder={() => void relinkFolder()}
              onDismissError={() => {
                dismissError()
                focusTab()
              }}
            />
          )}
        />
      </div>

      {/* The library has its own: there, its list says where the focus goes */}
      {editing && <AssetEditorModal asset={editing} onClose={() => setEditing(null)} />}
      {removing && <RemoveAssetModal asset={removing.asset} onConfirm={() => remove(removing)} onClose={() => setRemoving(null)} />}
      {isEffectsTab && summary && (
        <RelinkSummaryModal
          summary={summary}
          missingIds={new Set(missing.map(({ id }) => id))}
          isBusy={busy !== null}
          error={error}
          onRelink={(id) => void relinkOne(id)}
          onClose={() => {
            closeSummary()
            // The button that opened it may be gone, with the last missing sound
            requestAnimationFrame(() => {
              if (document.activeElement === document.body) focusTab()
            })
          }}
        />
      )}
    </div>
  )
}
