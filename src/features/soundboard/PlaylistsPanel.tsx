import { useEffect, useRef, useState } from 'react'
import { PiPlayFill, PiPlusBold, PiSkipForwardFill, PiStopFill, PiXBold } from 'react-icons/pi'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import type { Playlist } from '../../shared/types/investigation.types'
import { missingFileMessage } from '../../shared/missing-file'
import MissingBadge from '../../shared/ui/missing-badge/missing-badge'
import AssetOptions from './AssetOptions'
import ConfirmDeleteModal from './ConfirmDeleteModal'
import MoveButtons from './MoveButtons'
import PlaylistFormModal from './PlaylistFormModal'
import { togglePlaylist, toPlayable, usePlaylistState } from './playlist-playback'
import './decks.css'

type OpenModal = { kind: 'create' } | { kind: 'edit' | 'delete'; playlist: Playlist }

/** PlaylistsPanel — as playlists da investigação, no modo Preparo. */
export default function PlaylistsPanel() {
  const { investigationId, status, playlists, load, add, update, remove } = usePlaylistsStore()
  const { skipped } = usePlaylistState()
  const checkFiles = useAudioStore((s) => s.checkFiles)
  const isSkippedMissing = useAudioStore((s) => s.assets.some(({ title, missing_flag }) => title === skipped && missing_flag === 1))
  useEffect(() => {
    if (skipped !== null) void checkFiles()
  }, [skipped, checkFiles])
  const [modal, setModal] = useState<OpenModal | null>(null)
  const [error, setError] = useState<string | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const close = () => setModal(null)
  const isEmpty = status === 'ready' && playlists.length === 0
  const addPlaylistButton = (
    <button ref={addButton} type="button" className="is-primary" onClick={() => setModal({ kind: 'create' })}>
      <PiPlusBold aria-hidden="true" />Nova playlist
    </button>
  )

  const attempt = async (change: Promise<void>) => {
    setError(null)
    try {
      await change
    } catch (cause) {
      console.error('[Playlists]', cause)
      setError('Não foi possível salvar a mudança na playlist. Tente de novo.')
    }
  }

  if (status === 'error') {
    return (
      <div className="message is-error" role="alert">
        <p>Não foi possível ler as playlists. Isso não quer dizer que foram apagadas.</p>
        <button type="button" onClick={() => investigationId !== null && void load(investigationId)}>Tentar de novo</button>
      </div>
    )
  }

  return (
    <div className="decks">
      {!isEmpty && (
        <div className="decks-bar">
          {addPlaylistButton}
          <p className="hint">Cada faixa toca com o volume e o corte que tem no Liber Azathoth.</p>
        </div>
      )}
      {error && <p className="message is-error" role="alert">{error}</p>}
      {skipped !== null && (
        <p className="message is-error" role="alert">
          {isSkippedMissing ? missingFileMessage(skipped) : `Não foi possível tocar "${skipped}". O arquivo pode ter sido movido.`}
        </p>
      )}
      {isEmpty && (
        <div className="empty-state">
          <p>Nenhuma playlist ainda. Crie uma para encadear músicas e ambientes no Ao Vivo.</p>
          {addPlaylistButton}
        </div>
      )}
      <ul className="deck-list">
        {playlists.map((playlist) => (
          <PlaylistCard
            key={playlist.id}
            playlist={playlist}
            onChange={attempt}
            onEdit={() => setModal({ kind: 'edit', playlist })}
            onDelete={() => setModal({ kind: 'delete', playlist })}
          />
        ))}
      </ul>

      {modal?.kind === 'create' && <PlaylistFormModal onSave={add} onClose={close} />}
      {modal?.kind === 'edit' && (
        <PlaylistFormModal playlist={modal.playlist} onSave={(data) => update(modal.playlist.id, data)} onClose={close} />
      )}
      {modal?.kind === 'delete' && (
        <ConfirmDeleteModal
          title="Excluir playlist?"
          onConfirm={async () => {
            const { id } = modal.playlist
            await remove(id)
            if (PlaylistPlayer.getState().playback?.playlistId === id) PlaylistPlayer.stop()
          }}
          onDeleted={() => addButton.current?.focus()}
          onClose={close}
        >
          A playlist <strong>{modal.playlist.name}</strong> será apagada de vez. Os sons continuam no Liber Azathoth.
        </ConfirmDeleteModal>
      )}
    </div>
  )
}

type PlaylistCardProps = {
  playlist: Playlist
  onChange: (change: Promise<void>) => Promise<void>
  onEdit: () => void
  onDelete: () => void
}

function PlaylistCard({ playlist, onChange, onEdit, onDelete }: PlaylistCardProps) {
  const assets = useAudioStore((s) => s.assets)
  const { addItem, removeItem, moveItem } = usePlaylistsStore()
  const { playback } = usePlaylistState()
  const [chosen, setChosen] = useState('')
  const { id, name, mode } = playlist
  const { tracks } = toPlayable(playlist, assets)
  const current = playback?.playlistId === id ? playback : null
  const card = useRef<HTMLLIElement>(null)

  const removeTrack = async (itemId: number, index: number) => {
    await onChange(removeItem(id, itemId))
    // The track takes its button away, and the focus goes to the one of its neighbour
    setTimeout(() => {
      if (document.activeElement !== document.body) return
      const buttons = card.current?.querySelectorAll<HTMLButtonElement>('.deck-remove') ?? []
      const next = buttons[Math.min(index, buttons.length - 1)] ?? card.current?.querySelector('select')
      next?.focus()
    })
  }

  return (
    <li ref={card} className="deck">
      <div className="deck-heading">
        <h3>{name}</h3>
        <p className="hint">{mode === 'loop' ? 'Recomeça no fim' : 'Toca uma vez'}</p>
      </div>
      {tracks.length === 0 ? (
        <p className="hint">Sem faixas. Adicione a primeira abaixo.</p>
      ) : (
        <ol className="deck-items">
          {tracks.map(({ itemId, asset }, index) => {
            const label = `faixa ${index + 1}, ${asset.title}`
            return (
              <li key={itemId} aria-current={current?.itemId === itemId || undefined}>
                <span className="deck-item-name">
                  {asset.title} {asset.missing_flag === 1 && <MissingBadge />}
                </span>
                <MoveButtons
                  name={label}
                  index={index}
                  count={tracks.length}
                  onMove={(step) => void onChange(moveItem(id, itemId, step))}
                />
                <button type="button" className="deck-remove is-icon" aria-label={`Tirar ${label}`} onClick={() => void removeTrack(itemId, index)}>
                  <PiXBold aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {assets.length === 0 ? (
        <p className="hint">Importe sons no Liber Azathoth para montar a playlist.</p>
      ) : (
        <form
          className="deck-add"
          onSubmit={(e) => {
            e.preventDefault()
            if (chosen !== '') void onChange(addItem(id, Number(chosen)))
          }}
        >
          <select aria-label={`Som para ${name}`} value={chosen} onChange={(e) => setChosen(e.target.value)}>
            <option value="">Escolha um som</option>
            <AssetOptions assets={assets} />
          </select>
          <button type="submit" aria-label={`Adicionar a ${name}`} disabled={chosen === ''}>Adicionar</button>
        </form>
      )}
      <div className="deck-buttons">
        <button
          type="button"
          aria-label={`${current ? 'Parar' : 'Tocar'} ${name}`}
          disabled={tracks.length === 0 && !current}
          onClick={() => togglePlaylist(id)}
        >
          {current ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
          {current ? 'Parar' : 'Tocar'}
        </button>
        <button
          type="button"
          aria-label={`Próxima faixa de ${name}`}
          disabled={!current || tracks.length === 0}
          onClick={() => PlaylistPlayer.next()}
        >
          <PiSkipForwardFill aria-hidden="true" />Próxima
        </button>
        <button type="button" aria-label={`Editar ${name}`} onClick={onEdit}>Editar</button>
        <button type="button" className="is-quiet is-danger" aria-label={`Excluir ${name}`} onClick={onDelete}>Excluir</button>
      </div>
    </li>
  )
}
