import { useCallback, useEffect, useRef, useState } from 'react'
import { useInvestigationStore } from './investigation.store'
import { flushInvestigators, useInvestigatorsStore } from '../../state/investigators.store'
import { useMythosStore } from '../../state/mythos.store'
import { useSessionLogStore } from './session-log.store'
import type { InvestigationSummary } from '../../shared/types/investigation.types'
import type { InvestigationInput } from '../../shared/types/ipc'
import { filterInvestigations } from './investigation-list'
import type { ListFilters, SortOrder } from './investigation-list'
import InvestigationCard from './InvestigationCard'
import InvestigationFormModal from './InvestigationFormModal'
import DeleteInvestigationModal from './DeleteInvestigationModal'
import './investigations.css'

const INITIAL_FILTERS: ListFilters = { query: '', type: 'all', archived: false, sort: 'newest' }

const TYPE_FILTERS: { value: ListFilters['type']; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'campaign', label: 'Campanhas' },
  { value: 'oneshot', label: 'One-shots' }
]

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
  const {
    investigations, setInvestigations, addInvestigation, updateInvestigation, removeInvestigation, setActive
  } = useInvestigationStore()
  const setInvestigators = useInvestigatorsStore((s) => s.setInvestigators)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(investigations.length > 0 ? 'ready' : 'loading')
  const [filters, setFilters] = useState(INITIAL_FILTERS)
  const [modal, setModal] = useState<OpenModal | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const resultsRef = useRef<HTMLElement>(null)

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

  // Archiving, deleting or clearing filters can remove the focused control, which
  // sends the keyboard focus back to the top of the page. Keep it in this screen.
  useEffect(() => {
    if (document.activeElement === document.body) (resultsRef.current ?? headingRef.current)?.focus()
  }, [investigations, filters, modal])

  const change = (data: Partial<ListFilters>) => setFilters((current) => ({ ...current, ...data }))
  const clearFilters = () => change({ query: '', type: 'all' })
  const closeModal = () => setModal(null)

  const create = async (data: InvestigationInput) => {
    addInvestigation(await window.api.createInvestigation(data))
    // The new card must be visible, whatever was being filtered.
    change({ query: '', type: 'all', archived: false })
  }

  const edit = async (id: number, data: InvestigationInput) => {
    await window.api.updateInvestigation(id, data)
    updateInvestigation(id, data)
  }

  const remove = async (id: number) => {
    await window.api.deleteInvestigation(id)
    useSessionLogStore.getState().forget(id)
    removeInvestigation(id)
  }

  const attempt = async (message: string, action: () => Promise<void>) => {
    setActionError(null)
    try {
      await action()
    } catch (cause) {
      console.error('[Investigations]', cause)
      setActionError(message)
    }
  }

  const open = (investigation: InvestigationSummary) =>
    attempt(`Não foi possível abrir "${investigation.title}".`, async () => {
      await flushInvestigators() // or an old value could come back from the database
      setInvestigators(await window.api.getInvestigators(investigation.id))
      useMythosStore.getState().dispatch({ type: 'reset' })
      setActive(investigation)
    })

  const toggleArchived = ({ id, title, archived }: InvestigationSummary) =>
    attempt(`Não foi possível ${archived ? 'desarquivar' : 'arquivar'} "${title}".`, async () => {
      await window.api.setInvestigationArchived(id, !archived)
      updateInvestigation(id, { archived: archived ? 0 : 1 })
    })

  const archivedCount = investigations.filter((item) => item.archived).length
  const activeCount = investigations.length - archivedCount
  const visible = filterInvestigations(investigations, filters)
  const isFiltering = filters.query.trim() !== '' || filters.type !== 'all'

  const newButton = (
    <button type="button" className="is-primary" onClick={() => setModal({ kind: 'create' })}>
      + Nova Investigação
    </button>
  )

  return (
    <div className="feature-investigations">
      <header className="inv-header">
        <h2 ref={headingRef} tabIndex={-1}>Investigações</h2>
        {status === 'ready' && investigations.length > 0 && newButton}
      </header>

      {status === 'loading' && <p className="inv-loading" role="status">Abrindo os arquivos…</p>}

      {status === 'error' && (
        <div className="empty-state" role="alert">
          <h3>Não foi possível ler as investigações</h3>
          <p>O banco de dados não respondeu. Se continuar assim, reinicie o app.</p>
          <button
            type="button"
            className="is-primary"
            onClick={() => {
              setStatus('loading')
              load()
            }}
          >
            Tentar de novo
          </button>
        </div>
      )}

      {status === 'ready' && investigations.length === 0 && (
        <div className="empty-state">
          <h3>Nenhuma investigação ainda</h3>
          <p>Crie uma campanha ou um one-shot para abrir o Soundboard da sessão.</p>
          {newButton}
        </div>
      )}

      {status === 'ready' && investigations.length > 0 && (
        <>
          <div className="inv-controls">
            <input
              type="search"
              className="inv-search"
              aria-label="Buscar por título"
              placeholder="Buscar por título"
              value={filters.query}
              onChange={(e) => change({ query: e.target.value })}
              onKeyDown={(e) => {
                // The first Esc clears the search; with it empty, Esc goes back to the menu.
                if (e.key !== 'Escape' || filters.query === '') return
                e.stopPropagation()
                change({ query: '' })
              }}
            />
            <div className="segments" role="group" aria-label="Tipo">
              {TYPE_FILTERS.map(({ value, label }) => (
                <button key={value} type="button" aria-pressed={filters.type === value} onClick={() => change({ type: value })}>
                  {label}
                </button>
              ))}
            </div>
            <div className="segments" role="group" aria-label="Situação">
              <button type="button" aria-pressed={!filters.archived} onClick={() => change({ archived: false })}>
                Ativas ({activeCount})
              </button>
              <button type="button" aria-pressed={filters.archived} onClick={() => change({ archived: true })}>
                Arquivadas ({archivedCount})
              </button>
            </div>
            <select
              aria-label="Ordenar por"
              value={filters.sort}
              onChange={(e) => change({ sort: e.target.value as SortOrder })}
            >
              <option value="newest">Mais recentes</option>
              <option value="oldest">Mais antigas</option>
              <option value="title">A–Z</option>
            </select>
          </div>

          {actionError && <p className="message is-error" role="alert">{actionError}</p>}

          <section ref={resultsRef} className="inv-results" tabIndex={-1} aria-label="Resultados">
            <p className="inv-count" role="status">
              {visible.length === 1 ? '1 investigação' : `${visible.length} investigações`}
            </p>
            {visible.length > 0 ? (
              <ul className="inv-list">
                {visible.map((investigation) => (
                  <InvestigationCard
                    key={investigation.id}
                    investigation={investigation}
                    onOpen={() => void open(investigation)}
                    onEdit={() => setModal({ kind: 'edit', investigation })}
                    onToggleArchived={() => void toggleArchived(investigation)}
                    onDelete={() => setModal({ kind: 'delete', investigation })}
                  />
                ))}
              </ul>
            ) : isFiltering ? (
              <div className="empty-state">
                <h3>Nada encontrado</h3>
                <p>Nenhuma investigação {filters.archived ? 'arquivada' : 'ativa'} combina com a busca e o tipo escolhidos.</p>
                <button type="button" onClick={clearFilters}>Limpar filtros</button>
              </div>
            ) : filters.archived ? (
              <div className="empty-state">
                <h3>Nenhuma investigação arquivada</h3>
                <p>As que você arquivar ficam guardadas aqui, com tudo o que têm.</p>
                <button type="button" onClick={() => change({ archived: false })}>Ver ativas</button>
              </div>
            ) : (
              <div className="empty-state">
                <h3>Nenhuma investigação ativa</h3>
                <p>Todas estão em Arquivadas. Desarquive uma ou comece outra.</p>
                <button type="button" onClick={() => change({ archived: true })}>Ver arquivadas</button>
              </div>
            )}
          </section>
        </>
      )}

      {modal?.kind === 'create' && <InvestigationFormModal onSave={create} onClose={closeModal} />}
      {modal?.kind === 'edit' && (
        <InvestigationFormModal
          investigation={modal.investigation}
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
