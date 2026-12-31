import { useSyncExternalStore } from 'react'
import { PiLightningFill, PiListNumbersBold, PiMusicNotesFill, PiPlayFill, PiPlaylistFill, PiSkipForwardFill, PiStopFill, PiWavesBold, PiXBold } from 'react-icons/pi'
import type { ReactNode } from 'react'
import { BoutMusic } from '../../audio/BoutMusic'
import { PlaylistPlayer } from '../../audio/PlaylistPlayer'
import { usePlayingIds } from '../../audio/usePlayingIds'
import { activeStings } from '../../state/continuous-scene'
import { hasCue } from '../../state/scene-rules'
import { useAudioStore } from '../../state/audio.store'
import { useMythosStore } from '../../state/mythos.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { keyLabel, SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import AtmosphereMix from './AtmosphereMix'
import { usePlaylistState } from './playlist-playback'
import { describeStep } from './scene-form'
import { cancelNewestScene, goScene, strikeSting, useAtmosphere, useScenePlayer } from './scene-player'
import type { Scene } from '../../shared/types/investigation.types'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './now-playing.css'

const NEXT_HOTKEY = SESSION_SHORTCUTS.nextTrack.keys[0]
const GO_HOTKEY = SESSION_SHORTCUTS.go.keys[0]

/**
 * NowPlaying — what is on in Ao Vivo, in a box whose height never changes. Its
 * buttons are always there, off while they have nothing to act on. The GO only
 * has a place when a scene of the night waits for one.
 */
export default function NowPlaying({ loopsOn, scenes }: { loopsOn: number; scenes: readonly Scene[] }) {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const playlists = usePlaylistsStore((s) => s.playlists)
  const { scene, layerIds, stemIds } = useAtmosphere()
  const running = useScenePlayer((s) => s.running)
  const allScenes = useScenesStore((s) => s.scenes)
  // The tabletop may also start one that is not on the table
  const hasGo = (running !== null && hasCue(running.run.steps)) || scenes.some((one) => one.kind === 'sequential' && hasCue(one.steps))
  const isWaiting = running?.run.status === 'waiting'
  const afterGo = isWaiting ? running.run.steps[running.run.next + 1] : undefined
  const playingIds = usePlayingIds()
  const isVacuum = useMythosStore((s) => s.isVacuum)
  const level = useMythosStore((s) => s.level)
  const { playback } = usePlaylistState()
  const boutMusic = useSyncExternalStore(BoutMusic.subscribe, BoutMusic.getPlaying)
  const shortcuts = useShortcutsStore((s) => s.mode)
  const nextKey = keyLabel(NEXT_HOTKEY, shortcuts)
  const goKey = keyLabel(GO_HOTKEY, shortcuts)
  // Escape and the GO live here because the deck of scenes is not there when none goes to Ao Vivo
  useHotkeys({ [NEXT_HOTKEY.toLowerCase()]: () => PlaylistPlayer.next(), [GO_HOTKEY.toLowerCase()]: goScene, escape: cancelNewestScene }, shortcuts)

  const layers = [...layerIds, ...stemIds].filter((id) => playingIds.has(id)).length
  const typeOf = (id: number) => assets.find((asset) => asset.id === id)?.type
  const hasStings = scene !== null && activeStings(scene.stings, typeOf, level).length > 0
  /** The scene has stings, and none of them at this level. */
  const isQuietLevel = scene !== null && !hasStings && activeStings(scene.stings, typeOf).length > 0
  /** The one that Escape ends: the sequence runs over the atmosphere. */
  const newest = running?.scene ?? scene
  const stopLabel = newest ? t('scenes.stopNamed', { name: newest.name }) : t('live.stopScene')
  const playlist = playlists.find(({ id }) => id === playback?.playlistId)

  const items: { id: string; icon: ReactNode; text: string; /** In a narrow box. */ short?: string; onStop?: () => void }[] = [
    ...(boutMusic ? [{ id: 'bout', icon: <PiMusicNotesFill aria-hidden="true" />, text: t('live.boutMusic', { title: boutMusic.asset.title }), onStop: () => BoutMusic.stop() }] : []),
    ...(running ? [{ id: 'sequence', icon: <PiListNumbersBold aria-hidden="true" />, text: t(isWaiting ? 'live.sequenceWaiting' : 'live.sequence', { name: running.scene.name, step: running.run.next + 1, total: running.run.steps.length }) }] : []),
    ...(scene ? [{ id: 'atmosphere', icon: <PiWavesBold aria-hidden="true" />, text: tn('live.atmosphere', layers, { name: scene.name }) }] : []),
    ...(playback ? [{ id: 'track', icon: <PiPlaylistFill aria-hidden="true" />, text: playlist ? t('live.track', { name: playlist.name, title: playback.asset.title }) : playback.asset.title }] : []),
    // Under the music of a bout, the loops are not heard
    ...(loopsOn > 0 && !boutMusic ? [{ id: 'loops', icon: <PiPlayFill aria-hidden="true" />, text: tn('sounds.loopsOn', loopsOn), short: String(loopsOn) }] : [])
  ]

  return (
    <section className={`now-playing ${items.length > 0 ? 'is-on' : ''} ${hasGo ? 'has-go' : ''}`} aria-label={t('live.now')}>
      <ul className="now-items" data-count={items.length}>
        {items.length === 0 && <li className="now-rest">{t('live.nothingOn')}</li>}
        {items.map(({ id, icon, text, short, onStop }) => (
          <li key={id} title={text}>
            {icon}
            <span className={short && 'now-long'}>{text}</span>
            {short && <span className="now-short numeric" aria-hidden="true">{short}</span>}
            {onStop && (
              <button type="button" className="is-quiet now-end" aria-label={t('live.stopBoutMusic')} title={t('live.stopBoutMusic')} onClick={onStop}>
                <PiXBold aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {hasGo && (
        <button type="button" className={`now-button now-go ${isWaiting ? 'is-waiting' : ''}`} aria-label={t('live.go')} title={afterGo ? t('live.goNext', { next: describeStep(afterGo, assets, allScenes) }) : t(isWaiting ? 'live.go' : 'live.goIdle')} aria-keyshortcuts={goKey} disabled={!isWaiting} onClick={goScene}>
          <span className="now-go-word" aria-hidden="true">GO</span>
          {goKey && <kbd aria-hidden="true">{goKey}</kbd>}
        </button>
      )}
      <AtmosphereMix />
      <button type="button" className="now-button now-strike" aria-label={t('live.strike')} title={t(isQuietLevel ? 'scenes.noStingAtLevel' : isVacuum && hasStings ? 'live.strikeVacuum' : 'live.strike')} disabled={!hasStings || isVacuum} onClick={() => void strikeSting()}>
        <PiLightningFill aria-hidden="true" />
      </button>
      {/* Each click ends one scene: a double click would also end the one under it */}
      <button type="button" className="now-button" aria-label={stopLabel} title={stopLabel} aria-keyshortcuts="Escape" disabled={!newest} onClick={(e) => { if (e.detail <= 1) cancelNewestScene() }}>
        <PiStopFill aria-hidden="true" />
      </button>
      <button type="button" className="now-button now-next" aria-label={t('sounds.nextTrack')} title={t('sounds.nextTrack')} aria-keyshortcuts={nextKey} disabled={!playback} onClick={() => PlaylistPlayer.next()}>
        <PiSkipForwardFill aria-hidden="true" />
        {nextKey && <kbd aria-hidden="true">{nextKey}</kbd>}
      </button>
    </section>
  )
}
