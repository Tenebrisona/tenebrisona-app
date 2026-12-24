import { useState } from 'react'
import type { InvestigationSummary } from '../../shared/types/investigation.types'
import Modal from '../../shared/ui/modal/modal'
import { getLocale, t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type DeleteInvestigationModalProps = {
  investigation: InvestigationSummary
  onConfirm: () => Promise<void>
  onClose: () => void
}

export default function DeleteInvestigationModal({ investigation, onConfirm, onClose }: DeleteInvestigationModalProps) {
  useLocale()
  const [failed, setFailed] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const {
    title, archived, investigator_count: people, playlist_count: playlists, scene_count: scenes,
    event_count: events
  } = investigation

  const related = [
    people > 0 && tn('investigations.investigators', people),
    playlists > 0 && tn('investigations.playlists', playlists),
    scenes > 0 && tn('investigations.scenes', scenes),
    events > 0 && tn('investigations.events', events)
  ].filter((part) => part !== false)

  const confirm = async () => {
    setFailed(false)
    setDeleting(true)
    try {
      await onConfirm()
      onClose()
    } catch (cause) {
      console.error('[Investigations]', cause)
      setFailed(true)
      setDeleting(false)
    }
  }

  return (
    <Modal title={t('investigations.deleteTitle')} onClose={onClose}>
      <p className="inv-delete-text">
        <strong>{title}</strong>{t('investigations.deleteWill')}
        {related.length > 0 && t('investigations.deleteAlong', { list: new Intl.ListFormat(getLocale()).format(related) })}
        {t('investigations.deleteSounds')}
      </p>
      {!archived && <p className="inv-delete-text">{t('investigations.deleteHint')}</p>}
      {failed && <p className="message is-error" role="alert">{t('investigations.deleteFailed')}</p>}
      <div className="actions">
        <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
        <button type="button" data-ui-sound="small" className="is-danger" disabled={deleting} onClick={() => void confirm()}>
          {t('investigations.deleteForGood')}
        </button>
      </div>
    </Modal>
  )
}
