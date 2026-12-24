import { useState } from 'react'
import Modal from '../../shared/ui/modal/modal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

export default function ResetAllModal({ count, onConfirm, onClose }: { count: number; onConfirm: () => Promise<void>; onClose: () => void }) {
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
    <Modal title={t('nativeSounds.resetAllTitle')} onClose={onClose}>
      <div className="native-summary">
        <p>{t('nativeSounds.resetAllBody', { count })}</p>
        <p className="hint">{t('nativeSounds.resetAllKeeps')}</p>
        {status === 'failed' && <p className="message is-error" role="alert">{t('nativeSounds.resetAllFailed')}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className="is-danger" disabled={status === 'busy'} onClick={() => void confirm()}>{t('nativeSounds.resetAll')}</button>
        </div>
      </div>
    </Modal>
  )
}
