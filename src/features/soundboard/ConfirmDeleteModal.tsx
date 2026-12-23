import { useState } from 'react'
import type { ReactNode } from 'react'
import Modal from '../../shared/ui/modal/modal'

type ConfirmDeleteModalProps = {
  title: string
  children: ReactNode
  onConfirm: () => Promise<void>
  /** After it closes: the button that opened it is gone, and somebody must take the focus. */
  onDeleted: () => void
  onClose: () => void
}

export default function ConfirmDeleteModal({ title, children, onConfirm, onDeleted, onClose }: ConfirmDeleteModalProps) {
  const [status, setStatus] = useState<'idle' | 'deleting' | 'failed'>('idle')

  const confirm = async () => {
    setStatus('deleting')
    try {
      await onConfirm()
      onClose()
      setTimeout(onDeleted)
    } catch (cause) {
      console.error('[Soundboard]', cause)
      setStatus('failed')
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <div className="deck-form">
        <p>{children}</p>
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
