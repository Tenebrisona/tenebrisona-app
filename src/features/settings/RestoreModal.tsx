import { useState } from 'react'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import Modal from '../../shared/ui/modal/modal'

type RestoreModalProps = {
  /** Null for a file that the Keeper will choose. */
  name: string | null
  date: string | null
  onClose: () => void
}

export default function RestoreModal({ name, date, onClose }: RestoreModalProps) {
  useLocale()
  const [isRestoring, setIsRestoring] = useState(false)
  const [error, setError] = useState('')

  const confirm = async () => {
    if (isRestoring) return
    setIsRestoring(true)
    setError('')
    try {
      const result = await window.api.restoreBackup(name)
      if (result.status === 'refused') setError(result.message)
    } catch (cause) {
      console.error('[Settings]', cause)
      setError(t('backup.notRestored'))
    }
    // Also when the app is about to close: the Keeper may still give up on it
    setIsRestoring(false)
  }

  return (
    <Modal title={t('backup.confirmTitle')} onClose={onClose}>
      <div className="settings-restore">
        <p>{date === null ? t('backup.confirmFile') : t('backup.confirmOf', { date })}</p>
        <p>{t('backup.confirmSafety')}</p>
        {error && <p className="message is-error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" data-ui-sound="small" className="is-danger" aria-disabled={isRestoring} onClick={() => void confirm()}>
            {t(isRestoring ? 'backup.restarting' : 'backup.confirm')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
