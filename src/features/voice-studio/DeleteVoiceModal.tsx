import { useState } from 'react'
import Modal from '../../shared/ui/modal/modal'

type DeleteVoiceModalProps = {
  name: string
  onConfirm: () => Promise<void>
  onClose: () => void
}

export default function DeleteVoiceModal({ name, onConfirm, onClose }: DeleteVoiceModalProps) {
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
    <Modal title="Excluir voz?" onClose={onClose}>
      <div className="studio-delete">
        <p><strong>{name}</strong> e os ajustes dela se perdem de vez, em todas as investigações.</p>
        <p className="hint">Se ela estiver escolhida em uma sessão, a voz volta para Profundo.</p>
        {status === 'failed' && <p className="message is-error" role="alert">Não foi possível excluir. Tente de novo.</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="button" className="is-danger" disabled={status === 'deleting'} onClick={() => void confirm()}>Excluir voz</button>
        </div>
      </div>
    </Modal>
  )
}
