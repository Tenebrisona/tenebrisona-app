import { useState } from 'react'
import type { Asset } from '../../shared/types/investigation.types'
import Modal from '../../shared/ui/modal/modal'

type RemoveAssetModalProps = {
  asset: Asset
  onConfirm: () => Promise<void>
  onClose: () => void
}

export default function RemoveAssetModal({ asset, onConfirm, onClose }: RemoveAssetModalProps) {
  const [status, setStatus] = useState<'idle' | 'removing' | 'failed'>('idle')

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
    <Modal title="Remover som?" onClose={onClose}>
      <div className="library-editor">
        <p>
          <strong>{asset.title}</strong> sai da biblioteca, das playlists e das cenas, junto com os passos que o usam. O
          volume, o corte e as tags dele serão apagados de vez.
        </p>
        <p className="library-hint">O arquivo original continua no computador.</p>
        {status === 'failed' && <p className="library-error" role="alert">Não foi possível remover. Tente de novo.</p>}
        <div className="library-actions">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="button" className="library-danger" disabled={status === 'removing'} onClick={() => void confirm()}>
            Remover
          </button>
        </div>
      </div>
    </Modal>
  )
}
