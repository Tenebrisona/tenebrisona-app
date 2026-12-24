import { useEffect, useMemo, useRef, useState } from 'react'
import { PiPlayFill, PiPlusBold, PiSkipForwardFill, PiStopFill, PiXBold } from 'react-icons/pi'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { selectLibrary, useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import type { Playlist } from '../../shared/types/investigation.types'
import { missingFileMessage } from '../../shared/missing-file'
import MissingBadge from '../../shared/ui/missing-badge/missing-badge'
import AssetOptions from './AssetOptions'
import ConfirmDeleteModal from './ConfirmDeleteModal'
import MoveButtons from './MoveButtons'
import PlaylistFormModal from './PlaylistFormModal'
import { togglePlaylist, toPlayable, usePlaylistState } from './playlist-playback'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './decks.css'

type OpenModal = { kind: 'create' } | { kind: 'edit' | 'delete'; playlist: Playlist }

/** PlaylistsPanel — as playlists da investigação, no modo Preparo. */
export default function PlaylistsPanel() {
  useLocale()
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
      <PiPlusBold aria-hidden="true" />{t('sounds.newPlaylist')}
    </button>
  )

  const attempt = async (change: Promise<void>) => {
    setError(null)
    try {
      await change
    } catch (cause) {
      console.error('[Playlists]', cause)
      setError(t('sounds.playlistSaveFailed'))
    }
  }

  if (status === 'error') {
    return (
      <div className="message is-error" role="alert">
        <p>{t('sounds.playlistsFailed')}</p>
        <button type="button" onClick={() => investigationId !== null && void load(investigationId)}>{t('common.retry')}</button>
      </div>
    )
  }

  return (
    <div className="decks">
      {!isEmpty && (
        <div className="decks-bar">
          {addPlaylistButton}
          <p className="hint">{t('sounds.trackHint')}</p>
        </div>
      )}
      {error && <p className="message is-error" role="alert">{error}</p>}
      {skipped !== null && (
        <p className="message is-error" role="alert">
          {isSkippedMissing ? missingFileMessage(skipped) : t('sounds.playFailedMoved', { title: skipped })}
        </p>
      )}
      {isEmpty && (
        <div className="empty-state">
          <p>{t('sounds.noPlaylistsPrep')}</p>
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
          title={t('sounds.deletePlaylistTitle')}
          onConfirm={async () => {
            const { id } = modal.playlist
            await remove(id)
            if (PlaylistPlayer.getState().playback?.playlistId === id) PlaylistPlayer.stop()
          }}
          onDeleted={() => addButton.current?.focus()}
          onClose={close}
        >
          {t('sounds.deletePlaylist')}<strong>{modal.playlist.name}</strong>{t('sounds.deleteSoundsStay')}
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
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const library = useMemo(() => selectLibrary(assets), [assets])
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
        <p className="hint">{t(mode === 'loop' ? 'sounds.restartsAtEnd' : 'sounds.playsOnce')}</p>
      </div>
      {tracks.length === 0 ? (
        <p className="hint">{t('sounds.noTracks')}</p>
      ) : (
        <ol className="deck-items">
          {tracks.map(({ itemId, asset }, index) => {
            const label = t('sounds.trackLabel', { number: index + 1, title: asset.title })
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
                <button type="button" className="deck-remove is-icon" aria-label={t('sounds.removeNamed', { name: label })} onClick={() => void removeTrack(itemId, index)}>
                  <PiXBold aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {library.length === 0 ? (
        <p className="hint">{t('sounds.importToBuild')}</p>
      ) : (
        <form
          className="deck-add"
          onSubmit={(e) => {
            e.preventDefault()
            if (chosen !== '') void onChange(addItem(id, Number(chosen)))
          }}
        >
          <select aria-label={t('sounds.soundFor', { name })} value={chosen} onChange={(e) => setChosen(e.target.value)}>
            <option value="">{t('sounds.chooseSound')}</option>
            <AssetOptions assets={library} />
          </select>
          <button type="submit" aria-label={t('sounds.addTo', { name })} disabled={chosen === ''}>{t('sounds.add')}</button>
        </form>
      )}
      <div className="deck-buttons">
        <button
          type="button"
          aria-label={t(current ? 'sounds.stopNamed' : 'sounds.playNamed', { name })}
          disabled={tracks.length === 0 && !current}
          onClick={() => togglePlaylist(id)}
        >
          {current ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
          {t(current ? 'sounds.stop' : 'sounds.play')}
        </button>
        <button
          type="button"
          aria-label={t('sounds.nextTrackOf', { name })}
          disabled={!current || tracks.length === 0}
          onClick={() => PlaylistPlayer.next()}
        >
          <PiSkipForwardFill aria-hidden="true" />{t('sounds.next')}
        </button>
        <button type="button" aria-label={t('sounds.editNamed', { name })} onClick={onEdit}>{t('sounds.edit')}</button>
        <button type="button" className="is-quiet is-danger" aria-label={t('sounds.deleteNamed', { name })} onClick={onDelete}>{t('sounds.delete')}</button>
      </div>
    </li>
  )
}
