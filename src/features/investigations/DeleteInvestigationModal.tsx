import { useState } from 'react'
import type { InvestigationSummary } from '../../shared/types/investigation.types'
import Modal from '../../shared/ui/modal/modal'

const LIST_FORMAT = new Intl.ListFormat('pt-BR')

type DeleteInvestigationModalProps = {
  investigation: InvestigationSummary
  onConfirm: () => Promise<void>
  onClose: () => void
}

export default function DeleteInvestigationModal({ investigation, onConfirm, onClose }: DeleteInvestigationModalProps) {
  const [failed, setFailed] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const {
    title, archived, investigator_count: people, playlist_count: playlists, scene_count: scenes,
    event_count: events
  } = investigation

  const related = [
    people > 0 && `${people} ${people === 1 ? 'investigador' : 'investigadores'}`,
    playlists > 0 && `${playlists} ${playlists === 1 ? 'playlist' : 'playlists'}`,
    scenes > 0 && `${scenes} ${scenes === 1 ? 'cena' : 'cenas'}`,
    events > 0 && `${events} ${events === 1 ? 'evento' : 'eventos'} da timeline`
  ].filter((part) => part !== false)

  const confirm = async () => {
    setFailed(false)
    setDeleting(true)
    try {
      await onConfirm()
      onClose()
    } catch (cause) {
      console.error('[Investigations]', cause)
      setFailed(true)
      setDeleting(false)
    }
  }

  return (
    <Modal title="Excluir investigação?" onClose={onClose}>
      <p className="inv-delete-text">
        <strong>{title}</strong> será apagada de vez{related.length > 0 && `, junto com ${LIST_FORMAT.format(related)}`}. Os
        sons do Liber Azathoth não mudam.
      </p>
      {!archived && <p className="inv-delete-text">Para só tirar da lista, use Arquivar.</p>}
      {failed && <p className="message is-error" role="alert">Não foi possível excluir. Tente de novo.</p>}
      <div className="inv-form-actions">
        <button type="button" onClick={onClose}>Cancelar</button>
        <button type="button" className="is-danger" disabled={deleting} onClick={() => void confirm()}>
          Excluir de vez
        </button>
      </div>
    </Modal>
  )
}
