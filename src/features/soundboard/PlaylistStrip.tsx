import { PiPlayFill, PiSkipForwardFill, PiStopFill } from 'react-icons/pi'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import { togglePlaylist, toPlayable, usePlaylistState } from './playlist-playback'

const NEXT_HOTKEY = SESSION_SHORTCUTS.nextTrack.keys[0]

/** PlaylistStrip — the playlists in Ao Vivo. The one that plays shows its track and how far it is. */
export default function PlaylistStrip() {
  const assets = useAudioStore((s) => s.assets)
  const playlists = usePlaylistsStore((s) => s.playlists)
  const { playback } = usePlaylistState()
  useHotkeys({ [NEXT_HOTKEY.toLowerCase()]: () => PlaylistPlayer.next() })

  const playable = playlists.map((playlist) => toPlayable(playlist, assets)).filter(({ tracks }) => tracks.length > 0)
  if (playable.length === 0) return <p className="hint">Nenhuma playlist. Crie no Preparo.</p>

  return (
    <section className="playlist-strip" aria-label="Playlists">
      {playable.map(({ id, name, tracks }) => {
        const current = playback?.playlistId === id ? playback : null
        return (
          <div key={id} className="playlist-row">
            <button type="button" className="strip-button" aria-pressed={current !== null} title={`${name}, ${tracks.length} ${tracks.length === 1 ? 'faixa' : 'faixas'}`} onClick={() => togglePlaylist(id)}>
              {current ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
              <span className="strip-name">{name}</span>
              {current && <span className="strip-detail">{current.index + 1} de {tracks.length}: {current.asset.title}</span>}
            </button>
            <button
              type="button"
              className="strip-next"
              aria-label={`Próxima faixa de ${name}`}
              title={`Próxima faixa de ${name}`}
              aria-keyshortcuts={current ? NEXT_HOTKEY : undefined}
              disabled={!current}
              onClick={() => PlaylistPlayer.next()}
            >
              <PiSkipForwardFill aria-hidden="true" />
              {current && <kbd aria-hidden="true">{NEXT_HOTKEY}</kbd>}
            </button>
          </div>
        )
      })}
    </section>
  )
}
