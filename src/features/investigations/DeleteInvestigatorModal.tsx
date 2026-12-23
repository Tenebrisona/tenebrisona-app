import { useState } from 'react'
import type { Investigator } from '../../shared/types/investigation.types'
import Modal from '../../shared/ui/modal/modal'

type DeleteInvestigatorModalProps = {
  investigator: Investigator
  onConfirm: () => Promise<void>
  /** After it closes: the button that opened it is gone, and somebody must take the focus. */
  onDeleted: () => void
  onClose: () => void
}

export default function DeleteInvestigatorModal({ investigator, onConfirm, onDeleted, onClose }: DeleteInvestigatorModalProps) {
  const [status, setStatus] = useState<'idle' | 'deleting' | 'failed'>('idle')

  const confirm = async () => {
    setStatus('deleting')
    try {
      await onConfirm()
      onClose()
      setTimeout(onDeleted)
    } catch (cause) {
      console.error('[Investigators]', cause)
      setStatus('failed')
    }
  }

  return (
    <Modal title="Excluir investigador?" onClose={onClose}>
      <div className="sheet-form">
        <p>
          A ficha de <strong>{investigator.character_name}</strong> será apagada de vez. O que já está na linha do
          tempo continua lá.
        </p>
        {investigator.status !== 'dead' && (
          <p className="hint">Se o personagem morreu na história, edite a ficha e marque Morto.</p>
        )}
        {status === 'failed' && <p className="message is-error" role="alert">Não foi possível excluir. Tente de novo.</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="button" className="is-danger" disabled={status === 'deleting'} onClick={() => void confirm()}>
            Excluir de vez
          </button>
        </div>
      </div>
    </Modal>
  )
}
