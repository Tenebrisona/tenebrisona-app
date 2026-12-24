import { useState } from 'react'
import type { Investigator } from '../../shared/types/investigation.types'
import Modal from '../../shared/ui/modal/modal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type DeleteInvestigatorModalProps = {
  investigator: Investigator
  onConfirm: () => Promise<void>
  /** After it closes: the button that opened it is gone, and somebody must take the focus. */
  onDeleted: () => void
  onClose: () => void
}

export default function DeleteInvestigatorModal({ investigator, onConfirm, onDeleted, onClose }: DeleteInvestigatorModalProps) {
  useLocale()
  const [status, setStatus] = useState<'idle' | 'deleting' | 'failed'>('idle')

  const confirm = async () => {
    setStatus('deleting')
    try {
      await onConfirm()
      onClose()
      setTimeout(onDeleted)
    } catch (cause) {
      console.error('[Investigators]', cause)
      setStatus('failed')
    }
  }

  return (
    <Modal title={t('investigations.deleteInvestigatorTitle')} onClose={onClose}>
      <div className="sheet-form">
        <p>
          {t('investigations.deleteSheetOf')}<strong>{investigator.character_name}</strong>{t('investigations.deleteSheetRest')}
        </p>
        {investigator.status !== 'dead' && (
          <p className="hint">{t('investigations.markDeadInstead')}</p>
        )}
        {status === 'failed' && <p className="message is-error" role="alert">{t('investigations.deleteFailed')}</p>}
        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" data-ui-sound="small" className="is-danger" disabled={status === 'deleting'} onClick={() => void confirm()}>
            {t('investigations.deleteForGood')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
