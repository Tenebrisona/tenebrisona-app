import { PiPlayFill, PiSkipForwardFill, PiStopFill } from 'react-icons/pi'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { keyLabel, SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import { togglePlaylist, toPlayable, usePlaylistState } from './playlist-playback'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

const NEXT_HOTKEY = SESSION_SHORTCUTS.nextTrack.keys[0]

/** PlaylistStrip — the playlists in Ao Vivo. The one that plays shows its track and how far it is. */
export default function PlaylistStrip() {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const playlists = usePlaylistsStore((s) => s.playlists)
  const { playback } = usePlaylistState()
  const shortcuts = useShortcutsStore((s) => s.mode)
  const nextKey = keyLabel(NEXT_HOTKEY, shortcuts)
  useHotkeys({ [NEXT_HOTKEY.toLowerCase()]: () => PlaylistPlayer.next() }, shortcuts)

  const playable = playlists.map((playlist) => toPlayable(playlist, assets)).filter(({ tracks }) => tracks.length > 0)
  if (playable.length === 0) return <p className="hint">{t('sounds.noPlaylistsLive')}</p>

  return (
    <section className="playlist-deck" aria-label={t('sounds.playlists')}>
      <div className="playlist-strip">
        {playable.map(({ id, name, tracks }) => {
          const current = playback?.playlistId === id ? playback : null
          return (
            <button key={id} type="button" className="strip-button" aria-pressed={current !== null} title={current ? t('sounds.playlistNow', { name, index: current.index + 1, total: tracks.length, title: current.asset.title }) : tn('sounds.playlistTracks', tracks.length, { name })} onClick={() => togglePlaylist(id)}>
              {current ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
              <span className="strip-name">{name}</span>
              {current && <span className="strip-detail">{t('sounds.trackNow', { index: current.index + 1, total: tracks.length, title: current.asset.title })}</span>}
            </button>
          )
        })}
      </div>
      {/* Only one playlist plays at a time, so one button serves them all */}
      <button
        type="button"
        className="strip-next"
        aria-label={t('sounds.nextTrack')}
        title={t('sounds.nextTrack')}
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
