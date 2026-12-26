import { useEffect, useMemo, useRef, useState } from 'react'
import { PiArrowsDownUpBold, PiCloudFill, PiCopyFill, PiLinkBold, PiPlayFill, PiPlusBold, PiSkipForwardFill, PiStopFill, PiWarningFill, PiXBold } from 'react-icons/pi'
import { classifyHarmonicBridge } from '../../audio/music-transition-plan'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { selectLibrary, useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import type { Asset, Playlist } from '../../shared/types/investigation.types'
import { harmonyLabel, heardHarmony, relateKeys, sortPlaylistHarmonically } from '../../shared/harmony'
import { formatDuration } from '../../shared/format-time'
import { missingFileMessage } from '../../shared/missing-file'
import MissingBadge from '../../shared/ui/missing-badge/missing-badge'
import { playlistCover } from './button-cover'
import CoverBackdrop from './CoverBackdrop'
import ConfirmDeleteModal from './ConfirmDeleteModal'
import MoveButtons from './MoveButtons'
import PlaylistFormModal from './PlaylistFormModal'
import SoundPickerModal from './SoundPickerModal'
import { togglePlaylist, toPlayable, usePlaylistState } from './playlist-playback'
import { useInvestigationStore } from '../investigations/investigation.store'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './decks.css'

type OpenModal = { kind: 'create' } | { kind: 'edit' | 'delete'; playlist: Playlist }

/** PlaylistsPanel — as playlists da investigação, no modo Preparo. */
export default function PlaylistsPanel() {
  useLocale()
  const { investigationId, status, playlists, load, add, update, duplicate, remove, setInLive, swap } = usePlaylistsStore()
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
      <ul className="deck-list is-playlists">
        {playlists.map((playlist, index) => (
          <PlaylistCard
            key={playlist.id}
            playlist={playlist}
            index={index}
            count={playlists.length}
            onChange={attempt}
            onMove={(step) => void attempt(swap(playlist.id, playlists[index + step].id))}
            onShow={(isShown) => void attempt(setInLive(playlist.id, isShown))}
            onDuplicate={() => void attempt(duplicate(playlist.id))}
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
            useScenesStore.getState().forgetPlaylist(id)
            // The database forgets it too: the chases go back to the music of the scene
            const { activeInvestigation, updateInvestigation } = useInvestigationStore.getState()
            if (activeInvestigation?.chase_playlist_id === id) updateInvestigation(activeInvestigation.id, { chase_playlist_id: null })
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
  index: number
  count: number
  onChange: (change: Promise<void>) => Promise<void>
  onMove: (step: -1 | 1) => void
  onShow: (isShown: boolean) => void
  onDuplicate: () => void
  onEdit: () => void
  onDelete: () => void
}

function PlaylistCard({ playlist, index: place, count, onChange, onMove, onShow, onDuplicate, onEdit, onDelete }: PlaylistCardProps) {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const library = useMemo(() => selectLibrary(assets), [assets])
  const { addItem, removeItem, moveItem, reorderItems } = usePlaylistsStore()
  const { playback } = usePlaylistState()
  const [isPicking, setIsPicking] = useState(false)
  const { id, name, mode } = playlist
  const { tracks } = toPlayable(playlist, assets)
  const current = playback?.playlistId === id ? playback : null
  const measured = tracks.filter(({ asset }) => asset.duration_ms !== null)
  const total = measured.reduce((sum, { asset }) => sum + playedMs(asset), 0)
  const card = useRef<HTMLLIElement>(null)
  const [sortedOrder, setSortedOrder] = useState('')
  const order = playlist.items.map((item) => item.id).join()
  // Null when there is too little to sort by. What is not in the library keeps its place
  const harmonicOrder = useMemo(() => {
    const { tracks } = toPlayable(playlist, assets)
    const known = tracks.filter(({ asset }) => asset.type === 'music' && (asset.key !== null || asset.bpm !== null))
    if (known.length < 3) return null
    const present = new Set(tracks.map(({ itemId }) => itemId))
    const sorted = sortPlaylistHarmonically(tracks).values()
    return playlist.items.map((item) => (present.has(item.id) ? sorted.next().value!.itemId : item.id))
  }, [playlist, assets])
  const isSorted = harmonicOrder?.join() === order

  const sortTracks = (itemIds: number[]) => {
    void onChange(reorderItems(id, itemIds).then(() => setSortedOrder(itemIds.join())))
    // The button turns off under the focus, which goes to the next one
    setTimeout(() => {
      if (document.activeElement === document.body) card.current?.querySelector<HTMLButtonElement>('.deck-add')?.focus()
    })
  }

  const removeTrack = async (itemId: number, index: number) => {
    await onChange(removeItem(id, itemId))
    // The track takes its button away, and the focus goes to the one of its neighbour
    setTimeout(() => {
      if (document.activeElement !== document.body) return
      const buttons = card.current?.querySelectorAll<HTMLButtonElement>('.deck-remove') ?? []
      const next = buttons[Math.min(index, buttons.length - 1)] ?? card.current?.querySelector<HTMLButtonElement>('.deck-add')
      next?.focus()
    })
  }

  return (
    <li ref={card} className={`deck ${playlist.show_in_live === 0 ? 'is-hidden-live' : ''}`}>
      <div className="deck-heading">
        <h3>{name}</h3>
        <MoveButtons name={name} index={place} count={count} onMove={onMove} />
        <CoverBackdrop cover={playlistCover(playlist, assets, current?.asset.id ?? null)} />
      </div>
      <p className="deck-facts">
        <span className="hint">{t(mode === 'loop' ? 'sounds.restartsAtEnd' : 'sounds.playsOnce')}</span>
        {total > 0 && (
          <span className="hint numeric" title={t('sounds.totalTime')}>
            {measured.length < tracks.length ? t('sounds.atLeast', { time: formatDuration(total) }) : formatDuration(total)}
          </span>
        )}
        <label className="deck-check">
          <input type="checkbox" aria-label={t('scenes.showInLiveNamed', { name })} checked={playlist.show_in_live === 1} onChange={(e) => onShow(e.target.checked)} />
          {t('scenes.inLive')}
        </label>
      </p>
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
                  <TrackFacts asset={asset} />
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
                {playlist.crossfade_ms > 0 && index < tracks.length - 1 && <HarmonyLink from={asset} to={tracks[index + 1].asset} />}
              </li>
            )
          })}
        </ol>
      )}
      {harmonicOrder && (
        <div className="deck-sort">
          <button type="button" disabled={isSorted} title={isSorted ? t('sounds.alreadySorted') : undefined} onClick={() => sortTracks(harmonicOrder)}>
            <PiArrowsDownUpBold aria-hidden="true" />{t('sounds.sortByHarmony')}<span className="visually-hidden"> {t('sounds.inNamed', { name })}</span>
          </button>
          <span className="hint" role="status">{sortedOrder === order ? t('sounds.sorted') : ''}</span>
        </div>
      )}
      {library.length === 0 ? (
        <p className="hint">{t('sounds.importToBuild')}</p>
      ) : (
        <button type="button" className="deck-add" onClick={() => setIsPicking(true)}>
          <PiPlusBold aria-hidden="true" />{t('sounds.addSounds')}<span className="visually-hidden"> {t('sounds.toNamed', { name })}</span>
        </button>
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
        <button type="button" className="is-icon" aria-label={t('scenes.duplicateNamed', { name })} title={t('scenes.duplicate')} onClick={onDuplicate}><PiCopyFill aria-hidden="true" /></button>
        <button type="button" className="is-quiet is-danger" aria-label={t('sounds.deleteNamed', { name })} onClick={onDelete}>{t('sounds.delete')}</button>
      </div>
      {isPicking && (
        <SoundPickerModal
          title={t('sounds.soundFor', { name })}
          sounds={library}
          chosen={new Set(tracks.map(({ asset }) => asset.id))}
          isMany
          onPick={(asset) => void onChange(addItem(id, asset.id))}
          onClose={() => setIsPicking(false)}
        />
      )}
    </li>
  )
}

/** How the engine will take one music into the next, when the keys of both are known. */
function HarmonyLink({ from, to }: { from: Asset; to: Asset }) {
  if (from.type !== 'music' || to.type !== 'music' || !from.key || !to.key) return null
  const [out, into] = [heardHarmony(from), heardHarmony(to)]
  const relation = relateKeys(out.key!, into.key!)
  const isVeil = classifyHarmonicBridge(out, into) === 'shadow_veil'
  const label = isVeil || !relation ? t('sounds.shadowBridge') : t(`sounds.link_${relation}`)
  const why = isVeil ? t(relation ? 'sounds.veilTempoHint' : 'sounds.veilKeyHint') : t('sounds.harmonicHint')
  // A pitched tempo has no round number
  const heard = ({ bpm, key }: typeof out) => harmonyLabel({ key, bpm: bpm === null ? null : Math.round(bpm * 10) / 10 })
  return (
    <span className="deck-link" title={`${why} ${t('sounds.linkKeys', { from: heard(out), to: heard(into) })}`}>
      {isVeil ? <PiCloudFill aria-hidden="true" /> : <PiLinkBold aria-hidden="true" />}
      <span className="visually-hidden">{t('sounds.toNextTrack')} </span>
      {label}
    </span>
  )
}

/** An effect this short, between musics, is over before anyone notices. */
const SHORT_MS = 15_000

/** Without what the cut leaves out. */
const playedMs = ({ duration_ms, start_ms, end_ms }: Asset) => Math.max(0, Math.min(end_ms ?? Infinity, duration_ms ?? 0) - start_ms)

function TrackFacts({ asset }: { asset: Asset }) {
  const harmony = harmonyLabel(asset)
  const isShort = (asset.type === 'sfx' || asset.type === 'voice') && asset.duration_ms !== null && playedMs(asset) < SHORT_MS
  return (
    <span className="deck-track-facts numeric">
      {[asset.duration_ms !== null && formatDuration(playedMs(asset)), harmony].filter(Boolean).join(', ')}
      {isShort && <span className="deck-warning" title={t('sounds.shortTrackHint')}><PiWarningFill aria-hidden="true" />{t('sounds.shortTrack')}</span>}
    </span>
  )
}
