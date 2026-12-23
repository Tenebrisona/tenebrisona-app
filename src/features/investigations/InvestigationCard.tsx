import { PiCaretRightBold } from 'react-icons/pi'
import type { InvestigationSummary } from '../../shared/types/investigation.types'
import { formatSqliteDate, parseSqliteDate } from '../../shared/sqlite-date'
import { TYPE_LABELS } from './investigation-list'

type InvestigationCardProps = {
  investigation: InvestigationSummary
  /** What went wrong with this row, if anything did. */
  error: string | null
  onOpen: () => void
  onEdit: () => void
  onToggleArchived: () => void
  onDelete: () => void
}

/** The message can be born below the fold, on the last visible row. */
const reveal = (node: HTMLElement | null) => node?.scrollIntoView({ block: 'nearest' })

/** One row of the list. The columns are the same in every row. */
export default function InvestigationCard({
  investigation, error, onOpen, onEdit, onToggleArchived, onDelete
}: InvestigationCardProps) {
  const {
    id, title, type, notes, archived, created_at,
    investigator_count: count, insane_count: insane, dead_count: dead,
    lowest_sanity: lowest, average_sanity: average
  } = investigation
  const createdAt = parseSqliteDate(created_at)
  const conditions = [
    insane > 0 && `${insane} ${insane === 1 ? 'insano' : 'insanos'}`,
    dead > 0 && `${dead} ${dead === 1 ? 'morto' : 'mortos'}`
  ].filter((part) => part !== false)

  return (
    <li className="inv-row" data-investigation={id}>
      <div className="inv-info">
        <h3>{title}</h3>
        <p className="inv-meta">
          <span className={`badge inv-type is-${type}`}>{TYPE_LABELS[type]}</span>
          <span>
            Criada em <time className="numeric" dateTime={createdAt.toISOString()}>{formatSqliteDate(created_at)}</time>
          </span>
        </p>
        {notes && <p className="inv-notes">{notes}</p>}
      </div>

      <div className="inv-people numeric">
        <p>{count === 0 ? 'Nenhum investigador' : `${count} ${count === 1 ? 'investigador' : 'investigadores'}`}</p>
        {conditions.length > 0 && <p className="inv-detail">{conditions.join(', ')}</p>}
      </div>

      <dl className="inv-sanity numeric">
        <dt>Pior sanidade</dt>
        <dd className="inv-lowest">
          {lowest ?? (
            <>
              <span aria-hidden>—</span>
              <span className="visually-hidden">sem valor</span>
            </>
          )}
        </dd>
        {average !== null && count > 1 && (
          <>
            <dt className="visually-hidden">Sanidade média</dt>
            <dd className="inv-detail"><span aria-hidden>média </span>{average}</dd>
          </>
        )}
      </dl>

      <div className="inv-support">
        <button type="button" className="is-quiet" onClick={onEdit} aria-label={`Editar ${title}`}>Editar</button>
        <button
          type="button"
          className="is-quiet"
          onClick={onToggleArchived}
          aria-label={`${archived ? 'Desarquivar' : 'Arquivar'} ${title}`}
        >
          {archived ? 'Desarquivar' : 'Arquivar'}
        </button>
        <button type="button" className="is-quiet is-danger" onClick={onDelete} aria-label={`Excluir ${title}`}>
          Excluir
        </button>
      </div>

      <button type="button" className="inv-open" onClick={onOpen} aria-label={`Abrir ${title}`}>
        Abrir
        <PiCaretRightBold aria-hidden />
      </button>

      {error && (
        <p ref={reveal} className="message is-error inv-row-error" role="alert">{error}</p>
      )}
    </li>
  )
}
