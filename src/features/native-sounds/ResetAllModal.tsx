import { useState } from 'react'
import Modal from '../../shared/ui/modal/modal'

export default function ResetAllModal({ onConfirm, onClose }: { onConfirm: () => Promise<void>; onClose: () => void }) {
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
    <Modal title="Restaurar todos os efeitos?" onClose={onClose}>
      <div className="native-summary">
        <p>Os 18 sons voltam ao que o app faz por padrão. Você perde os volumes, os ajustes e a escolha de arquivo de cada um.</p>
        <p className="hint">Os seus arquivos continuam na biblioteca.</p>
        {status === 'failed' && <p className="message is-error" role="alert">Não foi possível restaurar. Tente de novo.</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="button" className="is-danger" disabled={status === 'busy'} onClick={() => void confirm()}>Restaurar todos</button>
        </div>
      </div>
    </Modal>
  )
}
