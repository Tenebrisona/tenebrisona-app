import { useCallback, useEffect, useRef, useState } from 'react'
import { PiPlusBold } from 'react-icons/pi'
import { saveInvestigation, useInvestigationStore } from './investigation.store'
import { useNotesStore } from './notes.store'
import { openInvestigators } from '../../state/investigators.store'
import { useChaseStore } from '../../state/chase.store'
import { useMythosStore } from '../../state/mythos.store'
import { useSessionLogStore } from './session-log.store'
import type { InvestigationSummary } from '../../shared/types/investigation.types'
import type { InvestigationInput, NewInvestigation } from '../../shared/types/ipc'
import { filterInvestigations } from './investigation-list'
import type { ListFilters, SortOrder } from './investigation-list'
import InvestigationCard from './InvestigationCard'
import InvestigationFormModal from './InvestigationFormModal'
import DeleteInvestigationModal from './DeleteInvestigationModal'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './investigations.css'

const TYPE_FILTERS = [
  { value: 'all', label: 'investigations.filterAll' },
  { value: 'campaign', label: 'investigations.filterCampaigns' },
  { value: 'oneshot', label: 'investigations.filterOneShots' }
] as const

type OpenModal =
  | { kind: 'create' }
  | { kind: 'edit' | 'delete'; investigation: InvestigationSummary }

/**
 * Investigations — Gerenciador de Investigações (Tela de Início)
 *
 * Lists, creates, edits, archives and deletes investigations. Opening one makes
 * it active, and App shows its tools.
 */
export default function Investigations() {
  useLocale()
  const {
    investigations, setInvestigations, addInvestigation, updateInvestigation, removeInvestigation, setActive,
    filters, setFilters: change
  } = useInvestigationStore()
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(investigations.length > 0 ? 'ready' : 'loading')
  const [modal, setModal] = useState<OpenModal | null>(null)
  const [actionError, setActionError] = useState<{ id: number; text: string } | null>(null)
  const [notice, setNotice] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  /** The investigation whose "Abrir" gets the focus next; null is "whatever is left". */
  const focusNext = useRef<number | null | undefined>(undefined)

  const load = useCallback(() => {
    window.api.getInvestigations().then(
      (list) => {
        setInvestigations(list)
        setStatus('ready')
      },
      (cause: unknown) => {
        console.error('[Investigations]', cause)
        setStatus('error')
      }
    )
  }, [setInvestigations])

  useEffect(load, [load])

  // Creating, archiving, deleting or clearing filters can leave the keyboard focus on a
  // control that is gone, or far from what changed. Put it on something useful.
  useEffect(() => {
    if (modal) return // the dialog keeps the focus until it closes
    const id = focusNext.current
    if (id === undefined && document.activeElement !== document.body) return
    focusNext.current = undefined
    const root = rootRef.current
    const target =
      root?.querySelector<HTMLElement>(`[data-investigation="${id}"] .inv-open`) ??
      root?.querySelector<HTMLElement>('.empty-state button') ??
      headingRef.current
    target?.focus()
  }, [investigations, filters, modal])

  // The notice is about the list as it was: it leaves with the next thing the Keeper does
  const openModal = (next: OpenModal) => {
    setNotice('')
    setModal(next)
  }
  const changeList = (data: Partial<ListFilters>) => {
    setNotice('')
    change(data)
  }
  const clearFilters = () => changeList({ query: '', type: 'all' })
  const closeModal = () => setModal(null)

  const showNew = (created: InvestigationSummary) => {
    addInvestigation(created)
    // The new row must be visible, whatever was being filtered. Focusing it scrolls to it.
    changeList({ query: '', type: 'all', archived: false })
    focusNext.current = created.id
  }

  const create = async (data: NewInvestigation) => {
    const created = await window.api.createInvestigation(data)
    showNew(created)
  }

  const duplicate = ({ id, title }: InvestigationSummary) =>
    attempt(id, t('investigations.duplicateFailed', { title }), async () => {
      const created = await window.api.duplicateInvestigation(id)
      showNew(created)
      setNotice(t('investigations.duplicated', { title: created.title }))
    })

  const edit = async (id: number, data: InvestigationInput) => {
    await saveInvestigation(id, data)
    useNotesStore.getState().forget(id)
  }

  /** The row below the one that is about to leave the list, or else the one above. */
  const neighbor = (id: number) => {
    const rows = filterInvestigations(investigations, filters)
    const at = rows.findIndex((row) => row.id === id)
    return (rows[at + 1] ?? rows[at - 1])?.id ?? null
  }

  const remove = async (id: number) => {
    const next = neighbor(id)
    await window.api.deleteInvestigation(id)
    focusNext.current = next
    useSessionLogStore.getState().forget(id)
    useNotesStore.getState().forget(id)
    removeInvestigation(id)
  }

  const attempt = async (id: number, message: string, action: () => Promise<void>) => {
    setActionError(null)
    setNotice('')
    try {
      await action()
    } catch (cause) {
      console.error('[Investigations]', cause)
      setActionError({ id, text: t('investigations.tryAgainOrRestart', { message }) })
    }
  }

  const open = (investigation: InvestigationSummary) =>
    attempt(investigation.id, t('investigations.openFailed', { title: investigation.title }), async () => {
      if (!(await openInvestigators(investigation.id))) {
        // Not "restart the app": what is not saved is only in the memory
        setActionError({
          id: investigation.id,
          text: t('investigations.openUnsaved', { title: investigation.title })
        })
        return
      }
      useMythosStore.getState().dispatch({ type: 'reset' })
      useChaseStore.getState().dispatch({ type: 'reset' })
      setActive(investigation)
    })

  const toggleArchived = ({ id, title, archived }: InvestigationSummary) =>
    attempt(id, t(archived ? 'investigations.unarchiveFailed' : 'investigations.archiveFailed', { title }), async () => {
      const next = neighbor(id)
      await window.api.setInvestigationArchived(id, !archived)
      focusNext.current = next
      updateInvestigation(id, { archived: archived ? 0 : 1 })
      setNotice(t(archived ? 'investigations.movedToActive' : 'investigations.movedToArchived', { title }))
    })

  const archivedCount = investigations.filter((item) => item.archived).length
  const activeCount = investigations.length - archivedCount
  const visible = filterInvestigations(investigations, filters)
  const isFiltering = filters.query.trim() !== '' || filters.type !== 'all'

  const newButton = (
    <button type="button" className="is-primary" data-ui-sound="small" onClick={() => openModal({ kind: 'create' })}>
      <PiPlusBold aria-hidden />
      {t('investigations.newInvestigation')}
    </button>
  )

  return (
    <div ref={rootRef} className="feature-investigations">
      <header className="inv-header has-rule">
        <h2 ref={headingRef} tabIndex={-1}>{t('investigations.heading')}</h2>
        {status === 'ready' && investigations.length > 0 && newButton}
      </header>

      {status === 'loading' && <p className="inv-loading" role="status">{t('investigations.opening')}</p>}

      {status === 'error' && (
        <div className="empty-state" role="alert">
          <h3>{t('investigations.loadFailedTitle')}</h3>
          <p>{t('investigations.loadFailed')}</p>
          <button
            type="button"
            className="is-primary"
            onClick={() => {
              setStatus('loading')
              load()
            }}
          >
            {t('common.retry')}
          </button>
        </div>
      )}

      {status === 'ready' && investigations.length === 0 && (
        <div className="empty-state">
          <h3>{t('investigations.emptyTitle')}</h3>
          <p>{t('investigations.emptyText')}</p>
          {newButton}
        </div>
      )}

      {status === 'ready' && investigations.length > 0 && (
        <>
          <div className="inv-controls">
            <input
              type="search"
              className="inv-search"
              aria-label={t('investigations.search')}
              placeholder={t('investigations.search')}
              value={filters.query}
              onChange={(e) => changeList({ query: e.target.value })}
              onKeyDown={(e) => {
                // The first Esc clears the search; with it empty, Esc goes back to the menu.
                if (e.key !== 'Escape' || filters.query === '') return
                e.stopPropagation()
                changeList({ query: '' })
              }}
            />
            <div className="segments" role="group" aria-label={t('investigations.typeGroup')}>
              {TYPE_FILTERS.map(({ value, label }) => (
                <button key={value} type="button" data-ui-sound="small" aria-pressed={filters.type === value} onClick={() => changeList({ type: value })}>
                  {t(label)}
                </button>
              ))}
            </div>
            <div className="segments" role="group" aria-label={t('investigations.statusGroup')}>
              <button type="button" data-ui-sound="small" aria-pressed={!filters.archived} onClick={() => changeList({ archived: false })}>
                {t('investigations.active', { count: activeCount })}
              </button>
              <button type="button" data-ui-sound="small" aria-pressed={filters.archived} onClick={() => changeList({ archived: true })}>
                {t('investigations.archived', { count: archivedCount })}
              </button>
            </div>
            <select
              aria-label={t('investigations.sortBy')}
              value={filters.sort}
              onChange={(e) => changeList({ sort: e.target.value as SortOrder })}
            >
              <option value="newest">{t('investigations.sortNewest')}</option>
              <option value="oldest">{t('investigations.sortOldest')}</option>
              <option value="opened">{t('investigations.sortOpened')}</option>
              <option value="title">A–Z</option>
            </select>
          </div>

          <section className="inv-results" aria-label={t('investigations.results')}>
            <p className={visible.length > 0 ? 'inv-count' : 'visually-hidden'} role="status">
              {tn('investigations.count', visible.length)}
            </p>
            {visible.length > 0 ? (
              <ul className="inv-list">
                {visible.map((investigation) => (
                  <InvestigationCard
                    key={investigation.id}
                    investigation={investigation}
                    error={actionError?.id === investigation.id ? actionError.text : null}
                    onOpen={() => void open(investigation)}
                    onEdit={() => openModal({ kind: 'edit', investigation })}
                    onDuplicate={() => void duplicate(investigation)}
                    onToggleArchived={() => void toggleArchived(investigation)}
                    onDelete={() => openModal({ kind: 'delete', investigation })}
                  />
                ))}
              </ul>
            ) : isFiltering ? (
              <div className="empty-state">
                <h3>{t('investigations.nothingFound')}</h3>
                <p>{t(filters.archived ? 'investigations.noneArchivedMatches' : 'investigations.noneActiveMatches')}</p>
                <button type="button" data-ui-sound="small" onClick={clearFilters}>{t('investigations.clearFilters')}</button>
              </div>
            ) : filters.archived ? (
              <div className="empty-state">
                <h3>{t('investigations.noArchivedTitle')}</h3>
                <p>{t('investigations.noArchived')}</p>
                <button type="button" data-ui-sound="small" onClick={() => changeList({ archived: false })}>{t('investigations.seeActive')}</button>
              </div>
            ) : (
              <div className="empty-state">
                <h3>{t('investigations.noActiveTitle')}</h3>
                <p>{t('investigations.noActive')}</p>
                <button type="button" data-ui-sound="small" onClick={() => changeList({ archived: true })}>{t('investigations.seeArchived')}</button>
              </div>
            )}
          </section>

          {/* Always there, so screen readers hear the text when it arrives */}
          <div className="inv-notice" role="status">
            {notice && <p className="message is-success">{notice}</p>}
          </div>
        </>
      )}

      {modal?.kind === 'create' && <InvestigationFormModal onSave={create} onClose={closeModal} />}
      {modal?.kind === 'edit' && (
        <InvestigationFormModal
          // What the dossier could not save yet is newer than the database
          investigation={{ ...modal.investigation, notes: useNotesStore.getState().drafts[modal.investigation.id] ?? modal.investigation.notes }}
          onSave={(data) => edit(modal.investigation.id, data)}
          onClose={closeModal}
        />
      )}
      {modal?.kind === 'delete' && (
        <DeleteInvestigationModal
          investigation={modal.investigation}
          onConfirm={() => remove(modal.investigation.id)}
          onClose={closeModal}
        />
      )}
    </div>
  )
}
