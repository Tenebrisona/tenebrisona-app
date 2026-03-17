import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import { togglePlaylist, toPlayable, usePlaylistState } from './playlist-playback'

const NEXT_HOTKEY = 'N'

/** PlaylistStrip — the playlists in Ao Vivo. The one that plays shows its track and how far it is. */
export default function PlaylistStrip() {
  const assets = useAudioStore((s) => s.assets)
  const playlists = usePlaylistsStore((s) => s.playlists)
  const { playback } = usePlaylistState()
  useHotkeys({ [NEXT_HOTKEY.toLowerCase()]: () => PlaylistPlayer.next() })

  const playable = playlists.map((playlist) => toPlayable(playlist, assets)).filter(({ tracks }) => tracks.length > 0)
  if (playable.length === 0) return null

  return (
    <section className="playlist-strip" aria-label="Playlists">
      {playable.map(({ id, name, tracks }) => {
        const current = playback?.playlistId === id ? playback : null
        return (
          <div key={id} className="playlist-row">
            <button type="button" className="strip-button" aria-pressed={current !== null} title={name} onClick={() => togglePlaylist(id)}>
              <span className="strip-name">
                <span aria-hidden="true">{current ? '■' : '▶'} </span>
                {name}
              </span>
              <span className="strip-detail">
                {current ? `${current.index + 1} de ${tracks.length}: ${current.asset.title}` : `${tracks.length} ${tracks.length === 1 ? 'faixa' : 'faixas'}`}
              </span>
            </button>
            <button
              type="button"
              className="strip-next"
              aria-label={`Próxima faixa de ${name}`}
              aria-keyshortcuts={current ? NEXT_HOTKEY : undefined}
              disabled={!current}
              onClick={() => PlaylistPlayer.next()}
            >
              <span aria-hidden="true">▶▶</span>
              {current && <kbd aria-hidden="true">{NEXT_HOTKEY}</kbd>}
            </button>
          </div>
        )
      })}
    </section>
  )
}
