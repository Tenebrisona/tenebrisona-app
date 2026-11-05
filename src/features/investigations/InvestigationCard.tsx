import { PiBookmarkSimpleFill, PiBooksFill, PiBrainFill, PiCaretRightBold, PiCopyFill, PiSkullFill, PiWarningFill } from 'react-icons/pi'
import type { InvestigationSummary } from '../../shared/types/investigation.types'
import { parseSqliteDate } from '../../shared/sqlite-date'
import { typeLabel } from './investigation-list'
import { formatDate, t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type InvestigationCardProps = {
  investigation: InvestigationSummary
  /** What went wrong with this row, if anything did. */
  error: string | null
  onOpen: () => void
  onEdit: () => void
  onDuplicate: () => void
  onToggleArchived: () => void
  onDelete: () => void
}

/** The message can be born below the fold, on the last visible row. */
const reveal = (node: HTMLElement | null) => node?.scrollIntoView({ block: 'nearest' })

/** One row of the list. The columns are the same in every row. */
export default function InvestigationCard({
  investigation, error, onOpen, onEdit, onDuplicate, onToggleArchived, onDelete
}: InvestigationCardProps) {
  useLocale()
  const {
    id, title, type, notes, era, archived, created_at, last_session_at, scene_count, playlist_count, missing_asset_count: missing,
    investigator_count: count, insane_count: insane, dead_count: dead,
    lowest_sanity: lowest, average_sanity: average
  } = investigation
  // The last play says more than the day it was created, once there is one
  const shownAt = parseSqliteDate(last_session_at ?? created_at)

  return (
    <li className="inv-row" data-investigation={id}>
      <div className="inv-info">
        <h3>{title}</h3>
        <p className="inv-meta">
          <span className={`badge inv-type is-${type}`}>{type === 'campaign' ? <PiBooksFill aria-hidden /> : <PiBookmarkSimpleFill aria-hidden />}{typeLabel(type)}</span>
          {era && <span className="badge">{t(`grimoire.era.${era}`)}</span>}
          {missing > 0 && (
            <span className="badge inv-missing" title={t('investigations.missingHint')}><PiWarningFill aria-hidden />{tn('investigations.missing', missing)}</span>
          )}
          <span>
            {t(last_session_at ? 'investigations.lastSession' : 'investigations.createdOn')}{' '}
            <time className="numeric" dateTime={shownAt.toISOString()}>{formatDate(shownAt, { dateStyle: 'medium', timeStyle: 'short' })}</time>
          </span>
        </p>
        {notes && <p className="inv-notes">{notes}</p>}
      </div>

      <div className="inv-people numeric">
        <p>{count === 0 ? t('investigations.noInvestigators') : tn('investigations.investigators', count)}</p>
        <p className="inv-decks">{tn('investigations.scenes', scene_count)}, {tn('investigations.playlists', playlist_count)}</p>
        {(insane > 0 || dead > 0) && (
          <p className="inv-conditions">
            {insane > 0 && <span className="badge"><PiBrainFill aria-hidden />{tn('investigations.insane', insane)}</span>}
            {dead > 0 && <span className="badge"><PiSkullFill aria-hidden />{tn('investigations.dead', dead)}</span>}
          </p>
        )}
      </div>

      <dl className="inv-sanity numeric">
        <dt>{t('investigations.worstSanity')}</dt>
        <dd className="inv-lowest">
          {lowest ?? (
            <>
              <span aria-hidden>—</span>
              <span className="visually-hidden">{t('investigations.noValue')}</span>
            </>
          )}
        </dd>
        {average !== null && count > 1 && (
          <>
            <dt className="visually-hidden">{t('investigations.averageSanity')}</dt>
            <dd className="inv-detail"><span aria-hidden>{t('investigations.average')}</span>{average}</dd>
          </>
        )}
      </dl>

      <div className="inv-support">
        <button type="button" className="is-quiet" onClick={onEdit} aria-label={t('investigations.editNamed', { name: title })}>{t('investigations.edit')}</button>
        <button type="button" className="is-quiet" onClick={onDuplicate} aria-label={t('investigations.duplicateNamed', { name: title })} title={t('investigations.duplicateHint')}>
          <PiCopyFill aria-hidden />
        </button>
        <button
          type="button"
          className="is-quiet"
          onClick={onToggleArchived}
          aria-label={t(archived ? 'investigations.unarchiveNamed' : 'investigations.archiveNamed', { name: title })}
        >
          {t(archived ? 'investigations.unarchive' : 'investigations.archive')}
        </button>
        <button type="button" className="is-quiet is-danger" onClick={onDelete} aria-label={t('investigations.deleteNamed', { name: title })}>
          {t('investigations.delete')}
        </button>
      </div>

      <button type="button" className="inv-open" data-ui-sound="small" onClick={onOpen} aria-label={t('investigations.openNamed', { name: title })}>
        {t('investigations.open')}
        <PiCaretRightBold aria-hidden />
      </button>

      {error && (
        <p ref={reveal} className="message is-error inv-row-error" role="alert">{error}</p>
      )}
    </li>
  )
}
