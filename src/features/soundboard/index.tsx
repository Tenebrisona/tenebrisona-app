import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PiPlayFill, PiStopFill } from 'react-icons/pi'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { EffectTooLongError } from '../../audio/effect-limit'
import { usePlayingIds } from '../../audio/usePlayingIds'
import { clipsKey, currentVolume, saveAssetVolume, useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import { useShortcutsStore } from '../../state/shortcuts.store'
import { NO_FILTERS, filterSounds, isFiltering } from '../../shared/sounds'
import type { SoundFilters } from '../../shared/sounds'
import { missingFileMessage } from '../../shared/missing-file'
import PlaybackRing from '../../shared/ui/playback-ring/PlaybackRing'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import { useSessionLog } from '../investigations/useSessionLog'
import { keyLabel, SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { EFFECT_SHORTCUT_IDS } from '../../shared/global-shortcuts'
import { useGlobalShortcuts } from '../../shared/ui/use-global-shortcuts'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import type { SessionMode } from '../../state/audio.store'
import type { Asset } from '../../shared/types/investigation.types'
import { filterByTag, tagFilters } from './tag-filter'
import type { TagFilter } from './tag-filter'
import LoadoutBar from './LoadoutBar'
import NowPlaying from './NowPlaying'
import PlaylistStrip from './PlaylistStrip'
import PrepFilters from './PrepFilters'
import SceneStrip from './SceneStrip'
import SoundIcon from './SoundIcon'
import { useLoadout } from './useLoadout'
import { useSceneError } from './scene-player'
import { soundCover } from './button-cover'
import CoverBackdrop from './CoverBackdrop'
import DeckTabs from './DeckTabs'
import type { DeckId } from './DeckTabs'
import Notices from './Notices'
import type { Notice } from './Notices'
import { usePlaylistState } from './playlist-playback'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './soundboard.css'
import './decks.css'

const HOTKEYS = SESSION_SHORTCUTS.effects.keys
const DECKS = ['scenes', 'playlists', 'loops'] as const satisfies readonly DeckId[]

type SoundboardProps = {
  mode: SessionMode
  /** From the rest of the session, to show with its own. Only in Ao Vivo. */
  notices?: Notice[]
  /** Only in Preparo. */
  onOpenLibrary?: () => void
}

/**
 * Soundboard — Playlists e Soundboard Imersivo (Dentro da Investigação)
 *
 * Loops (music and ambience) and one-shots, which duck the loops while they play.
 * The number keys fire the first nine effects in sight. Preparo chooses what goes
 * to the table, and Ao Vivo shows only that, with the scenes and playlists: in a
 * small window only one of these decks is in sight, but all of them stay in the
 * page, because their shortcuts live in them. A deck without anything is left out.
 */
export default function Soundboard({ mode, notices = [], onOpenLibrary }: SoundboardProps) {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const loadout = useLoadout()
  const [prepFilters, setPrepFilters] = useState<SoundFilters>(NO_FILTERS)
  const assetsStatus = useAudioStore((s) => s.assetsStatus)
  const loadAssets = useAudioStore((s) => s.loadAssets)
  const playingIds = usePlayingIds()
  const { log } = useSessionLog()
  const { skipped } = usePlaylistState()
  const playlistsStatus = usePlaylistsStore((s) => s.status)
  const scenesStatus = useScenesStore((s) => s.status)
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
  const { effects, loops: loadedLoops } = loadout
  const clips = clipsKey(effects)
  const latestEffects = useRef(effects)
  useEffect(() => {
    latestEffects.current = effects
  })
  useEffect(() => {
    void AssetPlayer.preload(latestEffects.current)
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
      AssetPlayer.cutLoop(asset.id)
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

  const isLive = mode === 'live'
  const inSight = useMemo(
    () => (isLive || !isFiltering(prepFilters) ? loadout : { effects: filterSounds(effects, prepFilters), loops: filterSounds(loadedLoops, prepFilters) }),
    [isLive, prepFilters, loadout, effects, loadedLoops]
  )
  const oneShots = inSight.effects
  const filters = tagFilters(oneShots)
  const filter = filters.some(({ value }) => value === selected) ? selected : 'all'
  const visible = filterByTag(oneShots, filter)
  const shortcuts = useShortcutsStore((s) => s.mode)
  useHotkeys(Object.fromEntries(visible.slice(0, HOTKEYS.length).map((asset, i) => [HOTKEYS[i], () => fire(asset)])), shortcuts)
  useGlobalShortcuts(Object.fromEntries(visible.slice(0, EFFECT_SHORTCUT_IDS.length).map((asset, i) => [EFFECT_SHORTCUT_IDS[i], () => fire(asset)])))
  /** Only the first effects in sight have a key. */
  const effectKey = (index: number) => (HOTKEYS[index] ? keyLabel(HOTKEYS[index], shortcuts) : undefined)

  const loops = (['music', 'ambience'] as const)
    .map((type) => ({ type, group: inSight.loops.filter((asset) => asset.type === type) }))
    .filter(({ group }) => group.length > 0)
  // All of them, also the ones that the scenes put on and that are not in the repertoire
  const loopsOn = assets.filter(({ id, type }) => playingIds.has(id) && (type === 'music' || type === 'ambience')).length
  const decks: DeckId[] = DECKS.filter((id) => loadout[id].length > 0)
  const deck = chosenDeck && decks.includes(chosenDeck) ? chosenDeck : decks[0]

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

  /** What the Keeper wrote about it: only in Preparo, where there is time to read. */
  const noteOf = ({ transcript_cue, keeper_notes }: Asset) => {
    const note = isLive ? '' : (transcript_cue ?? keeper_notes)
    return note && <span className="sound-note" title={note}>{note}</span>
  }
  /** Nothing in the library, nothing chosen or nothing found: each asks for something else. */
  const emptyText = (nothingImported: 'sounds.noLoops' | 'sounds.noEffects') =>
    isFiltering(prepFilters) ? 'loadout.nothingFound' : loadout.scope === 'curated' ? 'loadout.emptyRepertoire' : nothingImported

  const loopRow = (asset: Asset) => {
    const playing = playingIds.has(asset.id)
    return (
      <div key={asset.id} className="loop-row">
        <button type="button" className="loop-button" data-accent={accentOf(asset)} aria-pressed={playing} title={asset.title} onClick={() => toggleLoop(asset)}>
          {playing ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
          <span className="loop-title">{asset.title}{noteOf(asset)}</span>
          {swatch(asset)}
          {playing && <PlaybackRing id={asset.id} read={AssetPlayer.getProgress} />}
          <CoverBackdrop cover={soundCover(asset)} />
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
      {loops.length === 0 && assetsStatus === 'ready' && <p className="empty-state">{t(emptyText('sounds.noLoops'))}</p>}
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
          <NowPlaying loopsOn={loopsOn} scenes={loadout.scenes} />
          {decks.length > 1 && <DeckTabs shown={decks} open={deck} playingLoops={loopsOn} onOpen={setChosenDeck} />}
          <div className="live-decks" data-open={deck} data-count={decks.length}>
            {decks.includes('scenes') && <div className="live-deck is-scenes"><SceneStrip scenes={loadout.scenes} /></div>}
            {decks.includes('playlists') && <div className="live-deck is-playlists"><PlaylistStrip playlists={loadout.playlists} /></div>}
            {decks.includes('loops') && <div className="live-deck is-loops">{loopList}</div>}
            <Notices notices={problems} />
          </div>
        </>
      ) : (
        <>
          <div className="soundboard-prep">
            <LoadoutBar onOpenLibrary={onOpenLibrary} />
            <PrepFilters sounds={[...loadedLoops, ...effects]} filters={prepFilters} onChange={(change) => setPrepFilters((now) => ({ ...now, ...change }))} />
            <Notices notices={problems} />
          </div>
          {loopList}
        </>
      )}
      <div className="soundboard-effects">
        {filters.length > 0 && (
          <div className="soundboard-bar">
            <select
              className="soundboard-filter"
              aria-label={t('sounds.tagFilter')}
              data-hotkeys=""
              value={filter}
              onChange={(e) => setSelected(e.target.value as TagFilter)}
            >
              {filters.map(({ value, label }) => (
                <option key={value} value={value}>{isLive && value === 'all' ? t('sounds.allTagsShort') : label} ({filterByTag(oneShots, value).length})</option>
              ))}
            </select>
          </div>
        )}
        <section className="soundboard-grid" aria-label={t('sounds.effects')}>
          {oneShots.length === 0 && assetsStatus === 'ready' && <p className={isLive ? 'hint' : 'empty-state'}>{t(isLive ? 'live.noEffects' : emptyText('sounds.noEffects'))}</p>}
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
              <span className="sfx-title">{swatch(asset)}{asset.title}{noteOf(asset)}</span>
              <span className="sfx-mark" aria-hidden="true">
                {effectKey(i) && <kbd>{effectKey(i)}</kbd>}
                <SoundIcon type={asset.type} />
              </span>
              {playingIds.has(asset.id) && <PlaybackRing id={asset.id} read={AssetPlayer.getProgress} />}
              <CoverBackdrop cover={soundCover(asset)} />
            </button>
          ))}
        </section>
      </div>
    </div>
  )
}
