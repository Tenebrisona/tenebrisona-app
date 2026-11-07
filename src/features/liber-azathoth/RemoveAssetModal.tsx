import { useState } from 'react'
import type { Asset } from '../../shared/types/investigation.types'
import Modal from '../../shared/ui/modal/modal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import AssetUsageList from './AssetUsageList'
import { describeLosses } from '../../shared/sounds'

type RemoveAssetModalProps = {
  asset: Asset
  onConfirm: () => Promise<void>
  onClose: () => void
}

export default function RemoveAssetModal({ asset, onConfirm, onClose }: RemoveAssetModalProps) {
  useLocale()
  const [status, setStatus] = useState<'idle' | 'removing' | 'failed'>('idle')
  const losses = describeLosses(asset)
  const isInLibrary = asset.is_native_only === 0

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
    <Modal title={t(isInLibrary ? 'library.removeTitle' : 'library.removeEffectTitle')} onClose={onClose}>
      <div className="library-editor">
        <p>
          <strong>{asset.title}</strong> {t(isInLibrary ? 'library.removeBody' : 'library.removeEffectBody')}
        </p>
        <AssetUsageList assetId={asset.id} />
        {losses.length > 0 && <p>{t('library.removeLosses', { losses: losses.join(', ') })}</p>}
        <p className="hint">
          {asset.missing_flag === 1
            ? t('library.removeMissing')
            : t('library.removeKeepsFile')}
        </p>
        {status === 'failed' && <p className="message is-error" role="alert">{t('library.removeFailed')}</p>}
        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" data-ui-sound="small" className="is-danger" disabled={status === 'removing'} onClick={() => void confirm()}>
            {t('library.removeSound')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
