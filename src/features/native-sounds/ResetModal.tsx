import { useState } from 'react'
import type { ReactNode } from 'react'
import Modal from '../../shared/ui/modal/modal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type ResetModalProps = {
  title: string
  /** The name of the button that opened it. */
  action: string
  /** What is lost. */
  children: ReactNode
  onConfirm: () => Promise<void>
  onClose: () => void
}

export default function ResetModal({ title, action, children, onConfirm, onClose }: ResetModalProps) {
  useLocale()
  const [status, setStatus] = useState<'idle' | 'busy' | 'failed'>('idle')

  const confirm = async () => {
    setStatus('busy')
    try {
      await onConfirm()
      onClose()
    } catch (cause) {
      console.error('[NativeSounds]', cause)
      setStatus('failed')
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <div className="native-summary">
        {children}
        <p className="hint">{t('nativeSounds.resetKeepsFiles')}</p>
        {status === 'failed' && <p className="message is-error" role="alert">{t('nativeSounds.resetAllFailed')}</p>}
        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" data-ui-sound="small" className="is-danger" disabled={status === 'busy'} onClick={() => void confirm()}>{action}</button>
        </div>
      </div>
    </Modal>
  )
}
