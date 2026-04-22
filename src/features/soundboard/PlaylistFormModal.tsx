import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import type { Playlist, PlaylistMode } from '../../shared/types/investigation.types'
import { TITLE_MAX_LENGTH } from '../../shared/types/investigation.types'
import type { PlaylistUpdate } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'

type PlaylistFormModalProps = {
  /** Leave it out to create a new one. */
  playlist?: Playlist
  onSave: (data: PlaylistUpdate) => Promise<void>
  onClose: () => void
}

export default function PlaylistFormModal({ playlist, onSave, onClose }: PlaylistFormModalProps) {
  const [name, setName] = useState(playlist?.name ?? '')
  const [mode, setMode] = useState<PlaylistMode>(playlist?.mode ?? 'loop')
  const [problem, setProblem] = useState<{ text: string; isName?: boolean } | null>(null)
  const [saving, setSaving] = useState(false)
  const id = useId()

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving) return
    if (name.trim() === '') {
      setProblem({ text: 'Dê um nome para a playlist.', isName: true })
      document.getElementById(`${id}-name`)?.focus()
      return
    }
    setProblem(null)
    setSaving(true)
    try {
      await onSave({ name: name.trim(), mode })
      onClose()
    } catch (cause) {
      console.error('[Playlists]', cause)
      setProblem({ text: 'Não foi possível salvar no banco de dados. Tente de novo.' })
      setSaving(false)
    }
  }

  return (
    <Modal title={playlist ? 'Editar playlist' : 'Nova playlist'} onClose={onClose}>
      <form className="deck-form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="field">
          <label htmlFor={`${id}-name`}>Nome</label>
          <input
            id={`${id}-name`}
            type="text"
            value={name}
            maxLength={TITLE_MAX_LENGTH}
            autoComplete="off"
            aria-invalid={problem?.isName}
            aria-describedby={problem?.isName ? `${id}-problem` : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-mode`}>Depois da última faixa</label>
          <select id={`${id}-mode`} value={mode} onChange={(e) => setMode(e.target.value as PlaylistMode)}>
            <option value="loop">Recomeçar do início</option>
            <option value="oneshot">Parar</option>
          </select>
        </div>
        {problem && <p id={`${id}-problem`} className="message is-error" role="alert">{problem.text}</p>}
        <div className="actions">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="submit" className="is-primary" disabled={saving}>{playlist ? 'Salvar' : 'Criar playlist'}</button>
        </div>
      </form>
    </Modal>
  )
}
