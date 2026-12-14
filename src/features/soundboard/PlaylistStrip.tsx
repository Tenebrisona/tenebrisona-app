import { PiPlayFill, PiStopFill } from 'react-icons/pi'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { useAudioStore } from '../../state/audio.store'
import type { Playlist } from '../../shared/types/investigation.types'
import PlaybackRing from '../../shared/ui/playback-ring/PlaybackRing'
import { playlistCover } from './button-cover'
import CoverBackdrop from './CoverBackdrop'
import { togglePlaylist, toPlayable, usePlaylistState } from './playlist-playback'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

/** PlaylistStrip — the playlists in Ao Vivo. The one that plays shows its track and how far it is. */
export default function PlaylistStrip({ playlists }: { playlists: readonly Playlist[] }) {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const { playback } = usePlaylistState()

  return (
    <section className="playlist-strip" aria-label={t('sounds.playlists')}>
      {playlists.map((playlist) => {
        const { id, name, tracks } = toPlayable(playlist, assets)
        const current = playback?.playlistId === id ? playback : null
        return (
          <button key={id} type="button" className="strip-button" aria-pressed={current !== null} title={current ? t('sounds.playlistNow', { name, index: current.index + 1, total: tracks.length, title: current.asset.title }) : tn('sounds.playlistTracks', tracks.length, { name })} onClick={() => togglePlaylist(id)}>
            {current ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
            <span className="strip-name">{name}</span>
            {current && <span className="strip-detail">{t('sounds.trackNow', { index: current.index + 1, total: tracks.length, title: current.asset.title })}</span>}
            {current && <PlaybackRing id={current.asset.id} read={AssetPlayer.getProgress} />}
            <CoverBackdrop cover={playlistCover(playlist, assets, current?.asset.id ?? null)} />
          </button>
        )
      })}
    </section>
  )
}
