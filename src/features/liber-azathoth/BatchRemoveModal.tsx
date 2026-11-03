import { useEffect, useState } from 'react'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Asset } from '../../shared/types/investigation.types'
import Modal from '../../shared/ui/modal/modal'
import { describeLosses, listNames } from '../../shared/sounds'
import './batch.css'

type BatchRemoveModalProps = {
  assets: Asset[]
  onConfirm: () => Promise<void>
  onClose: () => void
}

export default function BatchRemoveModal({ assets, onConfirm, onClose }: BatchRemoveModalProps) {
  useLocale()
  const [status, setStatus] = useState<'idle' | 'removing' | 'failed'>('idle')
  /** Undefined while it is not known. */
  const [used, setUsed] = useState<ReadonlySet<number> | null>()
  const lossy = assets.filter((asset) => describeLosses(asset).length > 0)
  const inUse = assets.filter(({ id }) => used?.has(id))
  const titles = (list: Asset[]) => listNames(list.map(({ title }) => title), 5)

  useEffect(() => {
    window.api.getUsedAssetIds().then(
      (ids) => setUsed(new Set(ids)),
      (cause: unknown) => {
        console.error('[Library]', cause)
        setUsed(null)
      }
    )
  }, [])

  const confirm = async () => {
    setStatus('removing')
    try {
      await onConfirm()
      onClose()
    } catch (cause) {
      console.error('[Library]', cause)
      setStatus('failed')
    }
  }

  return (
    <Modal title={tn('library.batch.removeTitle', assets.length)} onClose={onClose}>
      <div className="batch-remove">
        <p>{t('library.batch.removeBody')}</p>
        <p role="status">
          {used === undefined ? t('library.batch.checkingUse')
            : used === null ? t('library.batch.useUnknown')
              : inUse.length > 0 ? t('library.batch.inUse', { names: titles(inUse) }) : t('library.batch.notInUse')}
        </p>
        {lossy.length > 0 && <p>{t('library.batch.losses', { names: titles(lossy) })}</p>}
        {status === 'failed' && <p className="message is-error" role="alert">{t('library.batch.removeFailed')}</p>}
        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
          <button
            type="button"
            data-ui-sound="small"
            className="is-danger"
            disabled={status === 'removing' || used === undefined}
            onClick={() => void confirm()}
          >
            {t('library.batch.removeConfirm')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
