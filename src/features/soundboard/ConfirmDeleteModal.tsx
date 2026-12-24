import { useState } from 'react'
import type { ReactNode } from 'react'
import Modal from '../../shared/ui/modal/modal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type ConfirmDeleteModalProps = {
  title: string
  children: ReactNode
  onConfirm: () => Promise<void>
  /** After it closes: the button that opened it is gone, and somebody must take the focus. */
  onDeleted: () => void
  onClose: () => void
}

export default function ConfirmDeleteModal({ title, children, onConfirm, onDeleted, onClose }: ConfirmDeleteModalProps) {
  useLocale()
  const [status, setStatus] = useState<'idle' | 'deleting' | 'failed'>('idle')

  const confirm = async () => {
    setStatus('deleting')
    try {
      await onConfirm()
      onClose()
      setTimeout(onDeleted)
    } catch (cause) {
      console.error('[Soundboard]', cause)
      setStatus('failed')
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <div className="deck-form">
        <p>{children}</p>
        {status === 'failed' && <p className="message is-error" role="alert">{t('sounds.deleteFailed')}</p>}
        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" data-ui-sound="small" className="is-danger" disabled={status === 'deleting'} onClick={() => void confirm()}>
            {t('sounds.deleteForGood')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
