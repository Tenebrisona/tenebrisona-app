import type { InvestigationSummary } from '../../shared/types/investigation.types'
import { formatSqliteDate, parseSqliteDate } from '../../shared/sqlite-date'
import { TYPE_LABELS } from './investigation-list'

type InvestigationCardProps = {
  investigation: InvestigationSummary
  onOpen: () => void
  onEdit: () => void
  onToggleArchived: () => void
  onDelete: () => void
}

export default function InvestigationCard({
  investigation, onOpen, onEdit, onToggleArchived, onDelete
}: InvestigationCardProps) {
  const { title, type, notes, archived, created_at } = investigation
  const createdAt = parseSqliteDate(created_at)

  return (
    <li className="inv-card">
      <div className="inv-card-heading">
        <h3>{title}</h3>
        <span className={`inv-badge is-${type}`}>{TYPE_LABELS[type]}</span>
      </div>
      <p className="inv-meta">
        Criada em <time dateTime={createdAt.toISOString()}>{formatSqliteDate(created_at)}</time>
      </p>
      {notes && <p className="inv-notes">{notes}</p>}
      {investigation.investigator_count > 0 && <p className="inv-meta">{describeInvestigators(investigation)}</p>}
      <div className="inv-actions">
        <button type="button" className="inv-primary" onClick={onOpen} aria-label={`Abrir ${title}`}>Abrir</button>
        <button type="button" className="inv-quiet" onClick={onEdit} aria-label={`Renomear ${title}`}>Renomear</button>
        <button
          type="button"
          className="inv-quiet"
          onClick={onToggleArchived}
          aria-label={`${archived ? 'Desarquivar' : 'Arquivar'} ${title}`}
        >
          {archived ? 'Desarquivar' : 'Arquivar'}
        </button>
        <button type="button" className="inv-quiet is-danger" onClick={onDelete} aria-label={`Excluir ${title}`}>
          Excluir
        </button>
      </div>
    </li>
  )
}

function describeInvestigators(item: InvestigationSummary): string {
  const count = item.investigator_count
  const parts = [`${count} ${count === 1 ? 'investigador' : 'investigadores'}`]
  if (item.average_sanity !== null) {
    parts.push(`sanidade média ${item.average_sanity}, menor ${item.lowest_sanity}`)
  }
  if (item.insane_count > 0) parts.push(`${item.insane_count} insano${item.insane_count === 1 ? '' : 's'}`)
  if (item.dead_count > 0) parts.push(`${item.dead_count} morto${item.dead_count === 1 ? '' : 's'}`)
  // The no-break space keeps the dot at the end of a line, never at the start.
  return parts.join('\u00a0· ')
}
