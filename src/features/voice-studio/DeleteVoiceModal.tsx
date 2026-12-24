import { useState } from 'react'
import Modal from '../../shared/ui/modal/modal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type DeleteVoiceModalProps = {
  name: string
  onConfirm: () => Promise<void>
  onClose: () => void
}

export default function DeleteVoiceModal({ name, onConfirm, onClose }: DeleteVoiceModalProps) {
  useLocale()
  const [status, setStatus] = useState<'idle' | 'deleting' | 'failed'>('idle')

  const confirm = async () => {
    setStatus('deleting')
    try {
      await onConfirm()
      onClose()
    } catch (cause) {
      console.error('[VoiceStudio]', cause)
      setStatus('failed')
    }
  }

  return (
    <Modal title={t('voiceStudio.deleteTitle')} onClose={onClose}>
      <div className="studio-delete">
        <p><strong>{name}</strong> {t('voiceStudio.deleteBody')}</p>
        <p className="hint">{t('voiceStudio.deleteHint')}</p>
        {status === 'failed' && <p className="message is-error" role="alert">{t('voiceStudio.deleteFailed')}</p>}
        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" data-ui-sound="small" className="is-danger" disabled={status === 'deleting'} onClick={() => void confirm()}>{t('voiceStudio.deleteConfirm')}</button>
        </div>
      </div>
    </Modal>
  )
}
