import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { createPortal } from 'react-dom'
import { PiDownloadSimpleFill, PiWarningFill } from 'react-icons/pi'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { AssetPreview } from '../../audio/AssetPreview'
import { findCompatibleMusic, harmonyLabel, relateKeys } from '../../shared/harmony'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { hasTag, listTags, tagKey } from '../../shared/tags'
import type { Asset } from '../../shared/types/investigation.types'
import { currentVolume, saveAssetVolume, selectLibrary, useAudioStore } from '../../state/audio.store'
import { useCollectionsStore } from '../../state/collections.store'
import AssetEditorModal from './AssetEditorModal'
import BatchBar from './BatchBar'
import CollectionsModal from './CollectionsModal'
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
import { rangeOf } from './batch'
import { fillDurations, needsDuration, nextUnmeasured } from './durations'
import { useImportStore } from './import.store'
import { useRelinkStore } from './relink.store'
import { useAssetPreview } from '../../audio/useAssetPreview'
import { useRowWindow } from './useRowWindow'
import { NO_FILTERS, countSounds, filterSounds, isFiltering, sortByTitle, sortSounds, typeLabel } from '../../shared/sounds'
import type { FilterContext, SoundSort } from '../../shared/sounds'
import './library.css'
import './relink.css'
import './covers.css'

/** Files over a dialog of the batch bar, which is inside the drop zone, are not for the library. */
const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files') && !(e.target as Element).closest?.('dialog')

/**
 * LibraryPage — Biblioteca, the first tab of the Liber Azathoth
 *
 * Imports local files and edits their metadata. The original files are never
 * changed or deleted. When one is moved, the Keeper points to where it is now.
 */
export default function LibraryPage({ status, showsMissing }: { status: HTMLElement | null; showsMissing: boolean }) {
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
  const [filters, setFilters] = useState(() => ({ ...NO_FILTERS, missing: showsMissing }))
  const [sort, setSort] = useState<SoundSort>('relevance')
  const collections = useCollectionsStore((s) => s.collections)
  const [isManaging, setManaging] = useState(false)
  const [usedIds, setUsedIds] = useState<ReadonlySet<number>>()
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<number>>(new Set())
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
  const tags = useMemo(() => listTags([{ tags: [...new Set(assets.flatMap((asset) => asset.tags))] }], locale), [assets, locale])
  // The last sound with a tag may lose it, and a collection may be deleted: then the filter has nothing to say
  const collection = collections.find(({ id }) => id === filters.collection)
  const collectionId = collection?.id ?? null
  const active = useMemo(() => {
    const liveTags = filters.tags.filter((tag) => hasTag({ tags }, tag))
    return { ...filters, tags: liveTags.length === filters.tags.length ? filters.tags : liveTags, collection: collectionId }
  }, [filters, tags, collectionId])
  // Typing stays ahead of a long list
  const query = useDeferredValue(filters.query)
  const searched = useMemo(() => ({ ...active, query }), [active, query])
  const context = useMemo((): FilterContext => ({ used: usedIds, members: collection && new Set(collection.asset_ids) }), [usedIds, collection])
  const matched = assets.find(({ id, type, key }) => id === matchId && type === 'music' && key !== null) ?? null
  const visible = useMemo(
    () => (matched ? findCompatibleMusic(matched, sorted) : sortSounds(filterSounds(sorted, searched, context), sort, query)),
    [matched, sorted, searched, context, sort, query]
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

  useEffect(() => {
    useCollectionsStore.getState().load().catch((cause: unknown) => {
      console.error('[Library]', cause)
      setError(t('library.collection.loadFailed'))
    })
  }, [])

  // Asked again each time the filter is turned on: a playlist may have changed since
  useEffect(() => {
    if (filters.usage === 'all') return
    window.api.getUsedAssetIds().then((ids) => setUsedIds(new Set(ids)), (cause: unknown) => console.error('[Library]', cause))
  }, [filters.usage])

  const playFailed = useCallback((asset: Asset) => setError(t('library.row.playFailed', { title: asset.title })), [])
  const { playingId, toggle: togglePlay, stop: stopPlaying } = useAssetPreview(playFailed)

  // For what reads the latest list without making the rows draw again
  const latest = useRef({ assets, visibleIds, inView: new Set<number>(), playingId })
  const anchor = useRef<number | null>(null)

  const selected = useMemo(() => assets.filter(({ id }) => selectedIds.has(id)), [assets, selectedIds])
  const hiddenCount = useMemo(() => {
    const shown = new Set(visibleIds)
    return selected.filter(({ id }) => !shown.has(id)).length
  }, [selected, visibleIds])

  const select = useCallback((asset: Asset, isRange: boolean) => {
    const from = isRange ? anchor.current : null
    anchor.current = asset.id
    setSelectedIds((old) => {
      const next = new Set(old)
      const isOn = !old.has(asset.id)
      for (const id of rangeOf(latest.current.visibleIds, from, asset.id)) {
        if (isOn) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }, [])

  const clearSelection = () => setSelectedIds(new Set())

  const favorite = useCallback(async (asset: Asset) => {
    const next = asset.favorite === 1 ? 0 : 1
    const { updateAsset } = useAudioStore.getState()
    updateAsset(asset.id, { favorite: next })
    try {
      await window.api.updateAsset(asset.id, { favorite: next })
    } catch (cause) {
      console.error('[Library]', cause)
      updateAsset(asset.id, { favorite: asset.favorite })
      setError(t('library.row.favoriteFailed', { title: asset.title }))
    }
  }, [])

  const toggleTag = useCallback((tag: string) => {
    setFound(null)
    setFilters((old) => ({
      ...old,
      tags: hasTag({ tags: [...old.tags] }, tag) ? old.tags.filter((other) => tagKey(other) !== tagKey(tag)) : [...old.tags, tag]
    }))
  }, [])

  const edit = useCallback((asset: Asset) => {
    stopPlaying()
    setEditing(asset)
  }, [stopPlaying])

  const askToRemove = useCallback((asset: Asset) => {
    stopPlaying()
    setRemoving(asset)
  }, [stopPlaying])

  // Ctrl+F goes to the search, from anywhere in the list
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'f' || document.querySelector('dialog[open]')) return
      e.preventDefault()
      setMatchId(null)
      // The bar may be coming back from the matches
      requestAnimationFrame(() => {
        searchRef.current?.focus()
        searchRef.current?.select()
      })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const hasUnmeasured = assets.some(needsDuration)
  useEffect(() => {
    if (!hasUnmeasured) return
    const stop = new AbortController()
    void fillDurations(
      () => nextUnmeasured(latest.current.assets, latest.current.inView),
      async (id, duration_ms) => {
        await window.api.updateAsset(id, { duration_ms })
        useAudioStore.getState().updateAsset(id, { duration_ms })
      },
      stop.signal
    )
    return () => stop.abort()
  }, [hasUnmeasured])

  useLayoutEffect(() => {
    latest.current = { assets, visibleIds, playingId, inView: new Set(rows.slots.map(({ index }) => visibleIds[index])) }
  })

  const changeFilters = (next: typeof filters) => {
    anchor.current = null
    setFilters(next)
    setFound(null)
  }

  /** Brings a sound into view, dropping the filters only when they hide it. */
  const reveal = (asset: Asset) => {
    if (filterSounds([asset], active, context).length === 0) setFilters(NO_FILTERS)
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
    row.querySelector<HTMLElement>('[data-control="edit"]')?.focus({ preventScroll: true })
  }, [found, query, filters.query])

  const relink = useCallback(async (id: number) => {
    await relinkOne(id)
    // The button goes away with the mark, and the focus stays on the sound
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return
      const edit = '[data-control="edit"]'
      const list = listRef.current
      // With the filter of missing files, the sound leaves the list along with the mark
      const target = list?.querySelector<HTMLElement>(`[data-sound="${id}"] ${edit}`) ?? list?.querySelector<HTMLElement>(edit) ?? searchRef.current
      target?.focus()
    })
  }, [relinkOne])

  const changeVolume = useCallback(async (asset: Asset, volume: number) => {
    AssetPlayer.setVolume(asset.id, volume)
    if (latest.current.playingId === asset.id) AssetPreview.update({ ...asset, volume })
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
    const next = listRef.current?.querySelector<HTMLElement>(`[data-sound="${after.id}"] [data-control="edit"]`)
    if (next) next.focus()
    else (searchRef.current ?? fileRef.current)?.focus()
  }, [removing, assets])

  const startImport = (files: File[]) => {
    setFound(null)
    if (assets.length === 0) fileRef.current?.focus() // the button of the empty library goes away
    void importFiles(files, importType)
  }

  const isFiltered = matched !== null || isFiltering(searched)
  const count = isFiltered ? t('library.countFiltered', { shown: visible.length, total: countSounds(assets.length) }) : countSounds(assets.length)

  return (
    <>
      <div
        className="library-page"
        onKeyDown={(e) => {
          // One step back, and not out of the library: first the selection, and then the matches
          if (e.key !== 'Escape' || e.defaultPrevented || (selected.length === 0 && !matched) || document.querySelector('dialog[open]')) return
          e.stopPropagation()
          if (selected.length > 0) clearSelection()
          else if (matched) reveal(matched)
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
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  // The summary of the search opens over the list
                  stopPlaying()
                  void relinkFolder()
                }}
              >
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
            <SoundFilterBar
              filters={active}
              sort={sort}
              tags={tags}
              collections={collections}
              searchRef={searchRef}
              onChange={changeFilters}
              onSort={setSort}
              onManageCollections={() => {
                stopPlaying()
                setManaging(true)
              }}
              onSelectAll={() => setSelectedIds(new Set([...selectedIds, ...visibleIds]))}
            />
          ))}

          {selected.length > 0 && (
            <BatchBar
              assets={selected}
              hidden={hiddenCount}
              tags={tags}
              onClear={() => {
                clearSelection()
                focusTools()
              }}
              onRemoved={() => {
                clearSelection()
                focusTools()
              }}
              onOpen={stopPlaying}
            />
          )}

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
                  isSelected={selectedIds.has(asset.id)}
                  isPlaying={playingId === asset.id}
                  activeTags={active.tags}
                  onRelink={relink}
                  onEdit={edit}
                  onRemove={askToRemove}
                  onSelect={select}
                  onPlay={togglePlay}
                  onFavorite={favorite}
                  onTag={toggleTag}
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
      {isManaging && <CollectionsModal onClose={() => setManaging(false)} />}
      {removing && (
        <RemoveAssetModal asset={removing} onConfirm={() => remove(removing)} onClose={() => setRemoving(null)} />
      )}
    </>
  )
}
