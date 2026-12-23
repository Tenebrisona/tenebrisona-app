import { PiPlayFill, PiSkipForwardFill, PiStopFill } from 'react-icons/pi'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { keyLabel, SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import { togglePlaylist, toPlayable, usePlaylistState } from './playlist-playback'

const NEXT_HOTKEY = SESSION_SHORTCUTS.nextTrack.keys[0]

/** PlaylistStrip — the playlists in Ao Vivo. The one that plays shows its track and how far it is. */
export default function PlaylistStrip() {
  const assets = useAudioStore((s) => s.assets)
  const playlists = usePlaylistsStore((s) => s.playlists)
  const { playback } = usePlaylistState()
  const shortcuts = useShortcutsStore((s) => s.mode)
  const nextKey = keyLabel(NEXT_HOTKEY, shortcuts)
  useHotkeys({ [NEXT_HOTKEY.toLowerCase()]: () => PlaylistPlayer.next() }, shortcuts)

  const playable = playlists.map((playlist) => toPlayable(playlist, assets)).filter(({ tracks }) => tracks.length > 0)
  if (playable.length === 0) return <p className="hint">Nenhuma playlist. Crie no Preparo.</p>

  return (
    <section className="playlist-deck" aria-label="Playlists">
      <div className="playlist-strip">
        {playable.map(({ id, name, tracks }) => {
          const current = playback?.playlistId === id ? playback : null
          return (
            <button key={id} type="button" className="strip-button" aria-pressed={current !== null} title={current ? `${name}, ${current.index + 1} de ${tracks.length}: ${current.asset.title}` : `${name}, ${tracks.length} ${tracks.length === 1 ? 'faixa' : 'faixas'}`} onClick={() => togglePlaylist(id)}>
              {current ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
              <span className="strip-name">{name}</span>
              {current && <span className="strip-detail">{current.index + 1} de {tracks.length}: {current.asset.title}</span>}
            </button>
          )
        })}
      </div>
      {/* Only one playlist plays at a time, so one button serves them all */}
      <button
        type="button"
        className="strip-next"
        aria-label="Próxima faixa"
        title="Próxima faixa"
        aria-keyshortcuts={nextKey}
        disabled={!playback}
        onClick={() => PlaylistPlayer.next()}
      >
        <PiSkipForwardFill aria-hidden="true" />
        {nextKey && <kbd aria-hidden="true">{nextKey}</kbd>}
      </button>
    </section>
  )
}
