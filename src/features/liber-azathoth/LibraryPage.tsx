import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { createPortal } from 'react-dom'
import { PiDownloadSimpleFill, PiWarningFill } from 'react-icons/pi'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { findCompatibleMusic, harmonyLabel, relateKeys } from '../../shared/harmony'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { listTags } from '../../shared/tags'
import type { Asset } from '../../shared/types/investigation.types'
import { currentVolume, saveAssetVolume, selectLibrary, useAudioStore } from '../../state/audio.store'
import AssetEditorModal from './AssetEditorModal'
import ImportBar from './ImportBar'
import ImportNotices from './ImportNotices'
import Notice from './Notice'
import RelinkSummaryModal from './RelinkSummaryModal'
import RemoveAssetModal from './RemoveAssetModal'
import SoundFilterBar from './SoundFilterBar'
import SoundRow from './SoundRow'
import { useAnalysisStore } from './analysis.store'
import { dropLabel, isShortOnly } from './import-type'
import type { ImportType } from './import-type'
import { useImportStore } from './import.store'
import { useRelinkStore } from './relink.store'
import { useRowWindow } from './useRowWindow'
import { NO_FILTERS, countSounds, filterSounds, sortByTitle, tagsOf, typeLabel } from './sounds'
import './library.css'
import './relink.css'
import './covers.css'

const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')

/**
 * LibraryPage — Biblioteca, the first tab of the Liber Azathoth
 *
 * Imports local files and edits their metadata. The original files are never
 * changed or deleted. When one is moved, the Keeper points to where it is now.
 */
export default function LibraryPage({ status }: { status: HTMLElement | null }) {
  const locale = useLocale()
  const { assets: allAssets, assetsStatus, loadAssets, checkFiles, removeAsset } = useAudioStore()
  const assets = useMemo(() => selectLibrary(allAssets), [allAssets])
  const { busy, summary, error: relinkError, relinkOne, relinkFolder, closeSummary, dismissError } = useRelinkStore()
  const analyzing = useAnalysisStore(
    ({ states }) => Object.values(states).filter(({ status }) => status === 'queued' || status === 'analyzing').length
  )
  const { progress, report, importFiles, dismiss } = useImportStore()
  const [importType, setImportType] = useState<ImportType>('music')
  const [isDragging, setIsDragging] = useState(false)
  const [filters, setFilters] = useState(NO_FILTERS)
  /** The music whose matches are on the list. */
  const [matchId, setMatchId] = useState<number | null>(null)
  /** A sound to bring into view. A new object asks again for the same one. */
  const [found, setFound] = useState<{ id: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Asset | null>(null)
  const [removing, setRemoving] = useState<Asset | null>(null)
  /** The list may only have the found sound after the search is cleared, one render later. */
  const isRevealing = useRef(false)
  /** The sound that takes the focus of a removed one. `id` is missing when there is no other. */
  const afterRemoval = useRef<{ id?: number } | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const sorted = useMemo(() => sortByTitle(assets, locale), [assets, locale])
  // The set first: this runs on every step of a volume, and most tags repeat
  const tags = useMemo(() => listTags([{ tags: [...new Set(assets.flatMap(tagsOf))] }], locale), [assets, locale])
  // The last sound with a tag may lose it, and then the filter has nothing to say
  const tag = filters.tag !== null && tags.includes(filters.tag) ? filters.tag : null
  const active = { ...filters, tag }
  // Typing stays ahead of a long list
  const query = useDeferredValue(filters.query)
  const matched = assets.find(({ id, type, key }) => id === matchId && type === 'music' && key !== null) ?? null
  const visible = useMemo(
    () => (matched ? findCompatibleMusic(matched, sorted) : filterSounds(sorted, { query, type: filters.type, tag })),
    [matched, sorted, query, filters.type, tag]
  )
  const visibleIds = useMemo(() => visible.map(({ id }) => id), [visible])
  const rows = useRowWindow(listRef, visibleIds, found?.id ?? null)
  const isEmpty = assetsStatus === 'ready' && assets.length === 0
  const missingIds = useMemo(
    () => new Set(assets.filter(({ missing_flag }) => missing_flag === 1).map(({ id }) => id)),
    [assets]
  )

  // Files may have been moved since the app opened
  useEffect(() => void checkFiles(), [checkFiles])

  const changeFilters = (next: typeof filters) => {
    setFilters(next)
    setFound(null)
  }

  /** Brings a sound into view, dropping the filters only when they hide it. */
  const reveal = (asset: Asset) => {
    if (filterSounds([asset], active).length === 0) setFilters(NO_FILTERS)
    setMatchId(null)
    isRevealing.current = true
    setFound({ id: asset.id })
  }

  /** For when the focused button leaves the page. */
  const focusTools = () => requestAnimationFrame(() => (searchRef.current ?? fileRef.current)?.focus())

  useEffect(() => {
    if (!found || !isRevealing.current || query !== filters.query) return
    isRevealing.current = false
    const list = listRef.current
    const row = list?.querySelector<HTMLElement>(`[data-sound="${found.id}"]`)
    if (!list || !row) return
    // Centers it by moving the list alone: scrollIntoView would also move the panel around it
    const center = () => {
      const { top, height } = row.getBoundingClientRect()
      list.scrollTop += top - list.getBoundingClientRect().top - (list.clientHeight - height) / 2
      row.scrollIntoView({ block: 'nearest' })
    }
    center()
    // Once more when the rows that came into view have their real heights
    requestAnimationFrame(() => requestAnimationFrame(center))
    row.querySelector<HTMLElement>('.library-row-actions button')?.focus({ preventScroll: true })
  }, [found, query, filters.query])

  const relink = useCallback(async (id: number) => {
    await relinkOne(id)
    // The button goes away with the mark, and the focus stays on the sound
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return
      listRef.current?.querySelector<HTMLElement>(`[data-sound="${id}"] .library-row-actions button`)?.focus()
    })
  }, [relinkOne])

  const changeVolume = useCallback(async (asset: Asset, volume: number) => {
    AssetPlayer.setVolume(asset.id, volume)
    try {
      await saveAssetVolume(asset, volume)
    } catch (cause) {
      console.error('[Library]', cause)
      AssetPlayer.setVolume(asset.id, currentVolume(asset))
      setError(t('library.volumeNotSaved', { title: asset.title }))
    }
  }, [])

  const showMatches = useCallback((asset: Asset) => {
    setMatchId(asset.id)
    setFound(null)
    listRef.current?.scrollTo(0, 0)
  }, [])

  const remove = async (asset: Asset) => {
    const index = visible.findIndex(({ id }) => id === asset.id)
    const neighbour = visible[index + 1] ?? visible[index - 1]
    await window.api.deleteAsset(asset.id)
    AssetPlayer.forget(asset.id)
    useAnalysisStore.getState().cancel(asset.id)
    // It may be far from the view, and it must be in the page to take the focus
    rows.keep(neighbour?.id ?? null)
    removeAsset(asset.id)
    afterRemoval.current = { id: neighbour?.id }
  }

  // The button that opened the dialog is gone, so the focus goes to the next sound. Only
  // once the dialog is closed: until then, nothing outside of it can take the focus
  useEffect(() => {
    const after = afterRemoval.current
    if (removing || !after) return
    afterRemoval.current = null
    const next = listRef.current?.querySelector<HTMLElement>(`[data-sound="${after.id}"] .library-row-actions button`)
    if (next) next.focus()
    else (searchRef.current ?? fileRef.current)?.focus()
  }, [removing, assets])

  const startImport = (files: File[]) => {
    setFound(null)
    if (assets.length === 0) fileRef.current?.focus() // the button of the empty library goes away
    void importFiles(files, importType)
  }

  const isFiltered = matched !== null || query !== '' || filters.type !== 'all' || tag !== null
  const count = isFiltered ? t('library.countFiltered', { shown: visible.length, total: countSounds(assets.length) }) : countSounds(assets.length)

  return (
    <>
      <div
        className="library-page"
        onKeyDown={(e) => {
          // One step back, and not out of the library
          if (e.key !== 'Escape' || !matched) return
          e.stopPropagation()
          reveal(matched)
        }}
      >
        {status && createPortal(
          <p className="hint numeric" role="status">
            {assets.length > 0 && count}
            {analyzing > 0 && t('library.analyzingCount', { count: analyzing })}
          </p>,
          status
        )}

        <div
          className="library-body"
          onDragOver={(e) => {
            if (!hasFiles(e)) return
            e.preventDefault()
            e.dataTransfer.dropEffect = progress ? 'none' : 'copy'
            setIsDragging(true)
          }}
          onDragLeave={(e) => {
            // Going from one child to another is not leaving
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsDragging(false)
          }}
          onDrop={(e) => {
            if (!hasFiles(e)) return
            e.preventDefault()
            setIsDragging(false)
            startImport([...e.dataTransfer.files])
          }}
        >
          <ImportBar type={importType} progress={progress} inputRef={fileRef} onType={setImportType} onFiles={startImport} />
          <ImportNotices
            report={report}
            onShow={(part, asset) => {
              dismiss(part)
              reveal(asset)
            }}
            onDismiss={(part) => {
              dismiss(part)
              focusTools()
            }}
          />
          {error && (
            <Notice
              tone="is-error"
              onClose={() => {
                setError(null)
                focusTools()
              }}
            >
              {error}
            </Notice>
          )}

          {missingIds.size > 0 && (
            <div className="message is-warning library-notice">
              <PiWarningFill aria-hidden="true" />
              <p role="status">
                {t(missingIds.size === 1 ? 'library.missingNotice_one' : 'library.missingNotice_other', { count: missingIds.size })}
              </p>
              <button type="button" disabled={busy !== null} onClick={() => void relinkFolder()}>
                {busy === 'folder' ? t('library.searching') : t('library.findFolder')}
              </button>
            </div>
          )}
          {relinkError && !summary && (
            <Notice
              tone="is-error"
              onClose={() => {
                dismissError()
                focusTools()
              }}
            >
              {relinkError}
            </Notice>
          )}

          {assetsStatus === 'error' && (
            <div className="message is-error library-notice" role="alert">
              <p>{t('library.loadFailed')}</p>
              <button type="button" onClick={() => void loadAssets()}>{t('common.retry')}</button>
            </div>
          )}

          {isEmpty && (
            <div className="empty-state">
              <h3>{t('library.emptyTitle')}</h3>
              <p>
                <strong>{typeLabel('music')}</strong> {t('library.and')} <strong>{typeLabel('ambience')}</strong> {t('library.emptyLoops')}{' '}
                <strong>{typeLabel('sfx')}</strong> {t('library.and')} <strong>{typeLabel('voice')}</strong> {t('library.emptyOnce')}
              </p>
              <p>{t('library.emptyHow')}</p>
              <button type="button" className="is-primary" disabled={progress !== null} onClick={() => fileRef.current?.click()}>
                {t('library.importFirst')}
              </button>
            </div>
          )}

          {assets.length > 0 && (matched ? (
            <div key={matched.id} className="library-filters">
              <p className="library-matched">
                {t('library.matching')} <strong>{matched.title}</strong> ({harmonyLabel(matched)})
              </p>
              {/* The button that opened this list may not be on it */}
              <button type="button" autoFocus onClick={() => reveal(matched)}>{t('library.backToAll')}</button>
            </div>
          ) : (
            <SoundFilterBar filters={active} tags={tags} searchRef={searchRef} onChange={changeFilters} />
          ))}

          {assets.length > 0 && visible.length === 0 && (
            <div className="empty-state">
              {matched ? (
                <>
                  <p>{t('library.noMatches')}</p>
                  <p className="hint">{t('library.matchRule')}</p>
                </>
              ) : (
                <>
                  <p>{t('library.noResults')}</p>
                  <button
                    type="button"
                    onClick={() => {
                      changeFilters(NO_FILTERS)
                      searchRef.current?.focus()
                    }}
                  >
                    {t('library.clearFilters')}
                  </button>
                </>
              )}
            </div>
          )}

          <ul className="library-list" ref={listRef} aria-label={t('library.list')} hidden={visible.length === 0} onFocus={rows.onFocus} onKeyDown={rows.onKeyDown}>
            {rows.slots.map(({ index, gap }) => {
              const asset = visible[index]
              return (
                <SoundRow
                  key={asset.id}
                  asset={asset}
                  position={index + 1}
                  count={visible.length}
                  gap={gap}
                  relation={matched?.key && asset.key ? relateKeys(matched.key, asset.key) : null}
                  isFound={found?.id === asset.id}
                  isSearching={asset.missing_flag === 1 && busy !== null}
                  onRelink={relink}
                  onEdit={setEditing}
                  onRemove={setRemoving}
                  onMatch={showMatches}
                  onVolume={changeVolume}
                />
              )
            })}
          </ul>

          {isDragging && (
            <div className="library-drop">
              <div>
                <PiDownloadSimpleFill aria-hidden="true" />
                {progress ? (
                  <p>{t('library.waitImport')}</p>
                ) : (
                  <>
                    <p>{dropLabel(importType)}</p>
                    <p className="hint">
                      {isShortOnly(importType) ? t('library.dropLimit') : t('library.originalKept')}
                    </p>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      {/* Outside the drop zone, so files dropped on the editor are not imported. */}
      {editing && <AssetEditorModal asset={editing} onClose={() => setEditing(null)} />}
      {summary && (
        <RelinkSummaryModal
          summary={summary}
          missingIds={missingIds}
          isBusy={busy !== null}
          error={relinkError}
          onRelink={(id) => void relinkOne(id)}
          onClose={() => {
            closeSummary()
            // The button that opened it may be gone, with the last missing sound
            requestAnimationFrame(() => {
              if (document.activeElement === document.body) focusTools()
            })
          }}
        />
      )}
      {removing && (
        <RemoveAssetModal asset={removing} onConfirm={() => remove(removing)} onClose={() => setRemoving(null)} />
      )}
    </>
  )
}
