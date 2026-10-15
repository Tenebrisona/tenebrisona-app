import { useCallback, useEffect, useMemo, useState } from 'react'
import { PiPlayFill, PiStopFill } from 'react-icons/pi'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { EffectTooLongError } from '../../audio/effect-limit'
import { usePlayingIds } from '../../audio/usePlayingIds'
import { clipsKey, currentVolume, saveAssetVolume, selectEffects, selectLibrary, useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { missingFileMessage } from '../../shared/missing-file'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import { useSessionLog } from '../investigations/useSessionLog'
import { keyLabel, SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import type { SessionMode } from '../../state/audio.store'
import type { Asset } from '../../shared/types/investigation.types'
import { filterByTag, tagFilters } from './tag-filter'
import type { TagFilter } from './tag-filter'
import PlaylistStrip from './PlaylistStrip'
import SceneStrip from './SceneStrip'
import { useSceneError } from './scene-player'
import DeckTabs from './DeckTabs'
import type { DeckId } from './DeckTabs'
import Notices from './Notices'
import type { Notice } from './Notices'
import { usePlaylistState } from './playlist-playback'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './soundboard.css'
import './decks.css'

const HOTKEYS = SESSION_SHORTCUTS.effects.keys

type SoundboardProps = {
  mode: SessionMode
  /** From the rest of the session, to show with its own. Only in Ao Vivo. */
  notices?: Notice[]
}

/**
 * Soundboard — Playlists e Soundboard Imersivo (Dentro da Investigação)
 *
 * Loops (music and ambience) and one-shots, which duck the loops while they play.
 * The number keys fire the first nine effects in sight. Ao Vivo adds scenes and
 * playlists: in a small window only one of these decks is in sight, but all of
 * them stay in the page, because their shortcuts live in them.
 */
export default function Soundboard({ mode, notices = [] }: SoundboardProps) {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const library = useMemo(() => selectLibrary(assets), [assets])
  const assetsStatus = useAudioStore((s) => s.assetsStatus)
  const loadAssets = useAudioStore((s) => s.loadAssets)
  const playingIds = usePlayingIds()
  const { log } = useSessionLog()
  const { skipped } = usePlaylistState()
  const playlistsStatus = usePlaylistsStore((s) => s.status)
  const scenesStatus = useScenesStore((s) => s.status)
  const hasScenes = useScenesStore((s) => s.scenes.length > 0)
  const hasPlaylists = usePlaylistsStore((s) => s.playlists.length > 0)
  const sceneError = useSceneError()
  const checkFiles = useAudioStore((s) => s.checkFiles)
  const isSkippedMissing = assets.some(({ title, missing_flag }) => title === skipped && missing_flag === 1)
  // A playlist only says that a track failed: the files tell why
  useEffect(() => {
    if (skipped !== null) void checkFiles()
  }, [skipped, checkFiles])
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<TagFilter>('all')
  const [chosenDeck, setChosenDeck] = useState<DeckId | null>(null)

  // Not on every change of the assets: dragging a volume would start it over at each step
  const clips = clipsKey(library)
  useEffect(() => {
    void AssetPlayer.preload(selectEffects(selectLibrary(useAudioStore.getState().assets)))
    return () => AssetPlayer.cancelPreload()
  }, [clips])

  /** The files tell whether it is gone; `otherwise` is for one that is still there. */
  const reportUnreadable = useCallback(async (asset: Asset, otherwise: string) => {
    await checkFiles()
    const isMissing = useAudioStore.getState().assets.some(({ id, missing_flag }) => id === asset.id && missing_flag === 1)
    setError(isMissing ? missingFileMessage(asset.title) : otherwise)
  }, [checkFiles])

  const attempt = async (asset: Asset, play: () => Promise<void>) => {
    setError(null)
    try {
      await play()
    } catch (cause) {
      console.error('[Soundboard]', cause)
      if (cause instanceof EffectTooLongError) {
        setError(t('sounds.effectTooLong', { title: asset.title }))
        return
      }
      await reportUnreadable(asset, t('sounds.playFailed', { title: asset.title }))
    }
  }

  // The timeline keeps the time of the click: a loop takes longer to load than an effect fired after it
  const toggleLoop = (asset: Asset) => {
    if (playingIds.has(asset.id)) {
      AssetPlayer.stopLoop(asset.id)
      return
    }
    const askedAt = new Date()
    void attempt(asset, async () => {
      if (await AssetPlayer.startLoop(asset)) log('track_played', { assetId: asset.id, title: asset.title }, askedAt)
    })
  }

  const fire = (asset: Asset) => {
    const askedAt = new Date()
    void attempt(asset, async () => {
      if (await AssetPlayer.fire(asset)) log('sfx_fired', { assetId: asset.id, title: asset.title }, askedAt)
    })
  }

  const changeVolume = async (asset: Asset, volume: number) => {
    setError(null)
    AssetPlayer.setVolume(asset.id, volume)
    try {
      await saveAssetVolume(asset, volume)
    } catch (cause) {
      console.error('[Soundboard]', cause)
      AssetPlayer.setVolume(asset.id, currentVolume(asset))
      setError(t('sounds.volumeFailed', { title: asset.title }))
    }
  }

  const oneShots = selectEffects(library)
  const filters = tagFilters(oneShots)
  const filter = filters.some(({ value }) => value === selected) ? selected : 'all'
  const visible = filterByTag(oneShots, filter)
  const shortcuts = useShortcutsStore((s) => s.mode)
  useHotkeys(Object.fromEntries(visible.slice(0, HOTKEYS.length).map((asset, i) => [HOTKEYS[i], () => fire(asset)])), shortcuts)
  /** Only the first effects in sight have a key. */
  const effectKey = (index: number) => (HOTKEYS[index] ? keyLabel(HOTKEYS[index], shortcuts) : undefined)

  const isLive = mode === 'live'
  const loops = (['music', 'ambience'] as const)
    .map((type) => ({ type, group: library.filter((asset) => asset.type === type) }))
    .filter(({ group }) => group.length > 0)
  const loopsOn = loops.flatMap(({ group }) => group).filter(({ id }) => playingIds.has(id)).length
  const deck = chosenDeck ?? (hasScenes ? 'scenes' : hasPlaylists ? 'playlists' : 'loops')

  const problems: Notice[] = [
    ...(error ? [{ text: error }] : []),
    ...(assetsStatus === 'error' ? [{ text: t('sounds.libraryFailed'), onRetry: () => void loadAssets() }] : []),
    ...(isLive && sceneError ? [{ text: sceneError }] : []),
    ...(isLive && skipped !== null ? [{ text: isSkippedMissing ? missingFileMessage(skipped) : t('sounds.playlistSkipped', { title: skipped }) }] : []),
    ...(isLive && (playlistsStatus === 'error' || scenesStatus === 'error')
      ? [{ text: t('sounds.decksFailed') }]
      : []),
    ...notices
  ]

  /** The marker color of a sound, only in Preparo: Ao Vivo stays as it is. */
  const accentOf = ({ color_accent }: Asset) => (isLive || color_accent === 'default' ? undefined : color_accent)
  const accentName = (asset: Asset) => {
    const accent = accentOf(asset)
    return accent && t('editor.card.colorOf', { color: t(`grimoire.color.${accent}`) })
  }
  const swatch = (asset: Asset) =>
    accentOf(asset) && <span className="accent-swatch" role="img" aria-label={accentName(asset)} title={accentName(asset)} />

  const loopRow = (asset: Asset) => {
    const playing = playingIds.has(asset.id)
    return (
      <div key={asset.id} className="loop-row">
        <button type="button" className="loop-button" data-accent={accentOf(asset)} aria-pressed={playing} title={asset.title} onClick={() => toggleLoop(asset)}>
          {playing ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
          <span className="loop-title">{asset.title}</span>
          {swatch(asset)}
        </button>
        <VolumeSlider
          label={t('sounds.volumeOf', { title: asset.title })}
          value={asset.volume}
          onChange={(volume) => void changeVolume(asset, volume)}
        />
      </div>
    )
  }
  const loopList = (
    <section className="soundboard-loops" aria-label={t('sounds.loops')}>
      {loops.length === 0 && assetsStatus === 'ready' && <p className={isLive ? 'hint' : 'empty-state'}>{t('sounds.noLoops')}</p>}
      {loops.map(({ type, group }) => (
        isLive ? group.map(loopRow) : (
          <div key={type} className="loop-group">
            <h3>{t(`sounds.${type}`)}</h3>
            {group.map(loopRow)}
          </div>
        )
      ))}
    </section>
  )

  return (
    <div className={`feature-soundboard is-${mode}`}>
      {isLive ? (
        <>
          <DeckTabs
            open={deck}
            playingLoops={loopsOn}
            onOpen={setChosenDeck}
          />
          <div className="live-decks" data-open={deck}>
            <div className="live-deck is-scenes"><SceneStrip /></div>
            <div className="live-deck is-playlists"><PlaylistStrip /></div>
            <div className="live-deck is-loops">{loopList}</div>
            <Notices notices={problems} />
          </div>
        </>
      ) : (
        <>
          <Notices notices={problems} />
          {loopList}
        </>
      )}
      <div className="soundboard-effects">
        <div className="soundboard-bar">
          {filters.length > 0 && (
            <select
              className="soundboard-filter"
              aria-label={t('sounds.tagFilter')}
              data-hotkeys=""
              value={filter}
              onChange={(e) => setSelected(e.target.value as TagFilter)}
            >
              {filters.map(({ value, label }) => (
                <option key={value} value={value}>{label} ({filterByTag(oneShots, value).length})</option>
              ))}
            </select>
          )}
          {/* In a wide window the loops scroll, and one that plays may be out of sight */}
          {isLive && <p className="loops-on">{loopsOn > 0 && <><PiPlayFill aria-hidden="true" />{tn('sounds.loopsOn', loopsOn)}</>}</p>}
        </div>
        <section className="soundboard-grid" aria-label={t('sounds.effects')}>
          {oneShots.length === 0 && assetsStatus === 'ready' && <p className={isLive ? 'hint' : 'empty-state'}>{t('sounds.noEffects')}</p>}
          {visible.map((asset, i) => (
            <button
              key={asset.id}
              type="button"
              className={`sfx-button ${playingIds.has(asset.id) ? 'is-playing' : ''}`}
              title={asset.title}
              data-accent={accentOf(asset)}
              aria-keyshortcuts={effectKey(i)}
              onClick={() => fire(asset)}
            >
              <span className="sfx-title">{swatch(asset)}{asset.title}</span>
              {effectKey(i) && <kbd aria-hidden="true">{effectKey(i)}</kbd>}
            </button>
          ))}
        </section>
      </div>
    </div>
  )
}
