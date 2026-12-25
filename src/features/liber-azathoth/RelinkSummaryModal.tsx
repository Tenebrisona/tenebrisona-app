import type { RelinkFolderResult, UnresolvedReason } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { countSounds, listNames } from '../../shared/sounds'

/** More than this, and the list is no longer read: the rows of the library have the same button. */
const SHOWN = 50

const REASONS: readonly UnresolvedReason[] = ['not_found', 'different_size', 'ambiguous', 'unknown_size', 'in_use']

type RelinkSummaryModalProps = {
  summary: RelinkFolderResult
  /** The sounds that are still missing, as some may be found one by one from here. */
  missingIds: ReadonlySet<number>
  isBusy: boolean
  error: string | null
  onRelink: (id: number) => void
  onClose: () => void
}

export default function RelinkSummaryModal({ summary, missingIds, isBusy, error, onRelink, onClose }: RelinkSummaryModalProps) {
  useLocale()
  const { relinked, unresolved } = summary
  const left = unresolved.filter(({ asset_id }) => missingIds.has(asset_id))
  const groups = REASONS
    .map((reason) => ({ reason, items: left.filter((item) => item.reason === reason) }))
    .filter(({ items }) => items.length > 0)

  return (
    <Modal title={t('library.searchDone')} onClose={onClose}>
      <div className="relink-summary">
        <p role="status">
          {relinked.length === 0
            ? t('library.noneRelinked')
            : t('library.relinked', { sounds: countSounds(relinked.length), names: listNames(relinked.map(({ title }) => title)) })}
        </p>
        {groups.map(({ reason, items }) => (
          <section key={reason}>
            <p className="hint">{t(`library.unresolved.${reason}`)}</p>
            <ul>
              {items.slice(0, SHOWN).map(({ asset_id, title }) => (
                <li key={asset_id}>
                  <span>{title}</span>
                  <button type="button" disabled={isBusy} aria-label={t('library.findFileOf', { title })} onClick={() => onRelink(asset_id)}>
                    {t('library.findFile')}
                  </button>
                </li>
              ))}
            </ul>
            {items.length > SHOWN && <p className="hint">{t('library.moreInList', { count: items.length - SHOWN })}</p>}
          </section>
        ))}
        {error && <p className="message is-error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" data-ui-sound="small" className="is-primary" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </Modal>
  )
}
