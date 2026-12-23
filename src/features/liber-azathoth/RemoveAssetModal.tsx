import { useState } from 'react'
import type { Asset } from '../../shared/types/investigation.types'
import Modal from '../../shared/ui/modal/modal'
import { describeLosses } from './sounds'

type RemoveAssetModalProps = {
  asset: Asset
  onConfirm: () => Promise<void>
  onClose: () => void
}

export default function RemoveAssetModal({ asset, onConfirm, onClose }: RemoveAssetModalProps) {
  const [status, setStatus] = useState<'idle' | 'removing' | 'failed'>('idle')
  const losses = describeLosses(asset)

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
    <Modal title="Remover da biblioteca?" onClose={onClose}>
      <div className="library-editor">
        <p>
          <strong>{asset.title}</strong> sai da biblioteca. Se estiver em playlists ou cenas, sai delas também, com os
          passos que o usam.
        </p>
        {losses.length > 0 && <p>Você perde de vez o que ajustou nele: {losses.join(', ')}.</p>}
        <p className="hint">
          {asset.missing_flag === 1
            ? 'O arquivo não foi encontrado. Se ele só mudou de lugar, use “Localizar arquivo” em vez de remover.'
            : 'O arquivo original continua no computador.'}
        </p>
        {status === 'failed' && <p className="message is-error" role="alert">Não foi possível remover. Tente de novo.</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="button" className="is-danger" disabled={status === 'removing'} onClick={() => void confirm()}>
            Remover som
          </button>
        </div>
      </div>
    </Modal>
  )
}
