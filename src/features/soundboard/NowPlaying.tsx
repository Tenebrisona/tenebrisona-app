import { PiLightningFill, PiListNumbersBold, PiPlayFill, PiPlaylistFill, PiSkipForwardFill, PiStopFill, PiWavesBold } from 'react-icons/pi'
import type { ReactNode } from 'react'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { usePlayingIds } from '../../audio/usePlayingIds'
import { activeStings } from '../../state/continuous-scene'
import { useAudioStore } from '../../state/audio.store'
import { useMythosStore } from '../../state/mythos.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { keyLabel, SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import { usePlaylistState } from './playlist-playback'
import { cancelNewestScene, stopAtmosphere, strikeSting, useAtmosphere, useScenePlayer } from './scene-player'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './now-playing.css'

const NEXT_HOTKEY = SESSION_SHORTCUTS.nextTrack.keys[0]

/**
 * NowPlaying — what is on in Ao Vivo, in a box whose height never changes. Its
 * three buttons are always there, off while they have nothing to act on.
 */
export default function NowPlaying({ loopsOn }: { loopsOn: number }) {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const playlists = usePlaylistsStore((s) => s.playlists)
  const { scene, layerIds, stemIds } = useAtmosphere()
  const running = useScenePlayer((s) => s.running)
  const playingIds = usePlayingIds()
  const isVacuum = useMythosStore((s) => s.isVacuum)
  const level = useMythosStore((s) => s.level)
  const { playback } = usePlaylistState()
  const shortcuts = useShortcutsStore((s) => s.mode)
  const nextKey = keyLabel(NEXT_HOTKEY, shortcuts)
  // Escape lives here because the deck of scenes is not there when none goes to Ao Vivo
  useHotkeys({ [NEXT_HOTKEY.toLowerCase()]: () => PlaylistPlayer.next(), escape: cancelNewestScene }, shortcuts)

  const layers = [...layerIds, ...stemIds].filter((id) => playingIds.has(id)).length
  const typeOf = (id: number) => assets.find((asset) => asset.id === id)?.type
  const hasStings = scene !== null && activeStings(scene.stings, typeOf, level).length > 0
  /** The scene has stings, and none of them at this level. */
  const isQuietLevel = scene !== null && !hasStings && activeStings(scene.stings, typeOf).length > 0
  const playlist = playlists.find(({ id }) => id === playback?.playlistId)

  const items: { id: string; icon: ReactNode; text: string; /** In a narrow box. */ short?: string }[] = [
    ...(running ? [{ id: 'sequence', icon: <PiListNumbersBold aria-hidden="true" />, text: t('live.sequence', { name: running.scene.name, step: running.run.next + 1, total: running.run.steps.length }) }] : []),
    ...(scene ? [{ id: 'atmosphere', icon: <PiWavesBold aria-hidden="true" />, text: tn('live.atmosphere', layers, { name: scene.name }) }] : []),
    ...(playback ? [{ id: 'track', icon: <PiPlaylistFill aria-hidden="true" />, text: playlist ? t('live.track', { name: playlist.name, title: playback.asset.title }) : playback.asset.title }] : []),
    ...(loopsOn > 0 ? [{ id: 'loops', icon: <PiPlayFill aria-hidden="true" />, text: tn('sounds.loopsOn', loopsOn), short: String(loopsOn) }] : [])
  ]

  return (
    <section className={`now-playing ${items.length > 0 ? 'is-on' : ''}`} aria-label={t('live.now')}>
      <ul className="now-items" data-count={items.length}>
        {items.length === 0 && <li className="now-rest">{t('live.nothingOn')}</li>}
        {items.map(({ id, icon, text, short }) => (
          <li key={id} title={text}>
            {icon}
            <span className={short && 'now-long'}>{text}</span>
            {short && <span className="now-short numeric" aria-hidden="true">{short}</span>}
          </li>
        ))}
      </ul>
      <button type="button" className="now-button" aria-label={t('live.strike')} title={t(isQuietLevel ? 'scenes.noStingAtLevel' : isVacuum && hasStings ? 'live.strikeVacuum' : 'live.strike')} disabled={!hasStings || isVacuum} onClick={() => void strikeSting()}>
        <PiLightningFill aria-hidden="true" />
      </button>
      <button type="button" className="now-button" aria-label={t('live.stopScene')} title={scene ? t('scenes.stopNamed', { name: scene.name }) : t('live.stopScene')} disabled={!scene} onClick={stopAtmosphere}>
        <PiStopFill aria-hidden="true" />
      </button>
      <button type="button" className="now-button now-next" aria-label={t('sounds.nextTrack')} title={t('sounds.nextTrack')} aria-keyshortcuts={nextKey} disabled={!playback} onClick={() => PlaylistPlayer.next()}>
        <PiSkipForwardFill aria-hidden="true" />
        {nextKey && <kbd aria-hidden="true">{nextKey}</kbd>}
      </button>
    </section>
  )
}
