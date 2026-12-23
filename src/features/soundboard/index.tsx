import { useCallback, useEffect, useState } from 'react'
import { PiPlayFill, PiStopFill } from 'react-icons/pi'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { EffectTooLongError } from '../../audio/effect-limit'
import { usePlayingIds } from '../../audio/usePlayingIds'
import { clipsKey, currentVolume, saveAssetVolume, selectEffects, useAudioStore } from '../../state/audio.store'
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
  const assets = useAudioStore((s) => s.assets)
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
  const clips = clipsKey(assets)
  useEffect(() => {
    void AssetPlayer.preload(selectEffects(useAudioStore.getState().assets))
    return () => AssetPlayer.cancelPreload()
  }, [clips])

  /** The files tell whether it is gone; `otherwise` is for one that is still there. */
  const reportUnreadable = useCallback(async (asset: Asset, otherwise: string) => {
    await checkFiles()
    const isMissing = useAudioStore.getState().assets.some(({ id, missing_flag }) => id === asset.id && missing_flag === 1)
    setError(isMissing ? missingFileMessage(asset.title) : otherwise)
  }, [checkFiles])

  // A loop can break long after its click
  useEffect(() => AssetPlayer.onLoopFailed((asset) => {
    void reportUnreadable(asset, `"${asset.title}" parou: não foi possível continuar a ler o arquivo.`)
  }), [reportUnreadable])

  const attempt = async (asset: Asset, play: () => Promise<void>) => {
    setError(null)
    try {
      await play()
    } catch (cause) {
      console.error('[Soundboard]', cause)
      if (cause instanceof EffectTooLongError) {
        setError(`"${asset.title}" passa de 10 minutos e não pode tocar como efeito. Mude o tipo para Música ou Ambiente no Liber Azathoth.`)
        return
      }
      await reportUnreadable(asset, `Não foi possível tocar "${asset.title}". O arquivo pode ter sido movido ou estar em um formato não suportado.`)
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
      setError(`Não foi possível salvar o volume de "${asset.title}".`)
    }
  }

  const oneShots = selectEffects(assets)
  const filters = tagFilters(oneShots)
  const filter = filters.some(({ value }) => value === selected) ? selected : 'all'
  const visible = filterByTag(oneShots, filter)
  const shortcuts = useShortcutsStore((s) => s.mode)
  useHotkeys(Object.fromEntries(visible.slice(0, HOTKEYS.length).map((asset, i) => [HOTKEYS[i], () => fire(asset)])), shortcuts)
  /** Only the first effects in sight have a key. */
  const effectKey = (index: number) => (HOTKEYS[index] ? keyLabel(HOTKEYS[index], shortcuts) : undefined)

  const isLive = mode === 'live'
  const loops = (['music', 'ambience'] as const)
    .map((type) => ({ type, group: assets.filter((asset) => asset.type === type) }))
    .filter(({ group }) => group.length > 0)
  const loopsOn = loops.flatMap(({ group }) => group).filter(({ id }) => playingIds.has(id)).length
  const deck = chosenDeck ?? (hasScenes ? 'scenes' : hasPlaylists ? 'playlists' : 'loops')

  const problems: Notice[] = [
    ...(error ? [{ text: error }] : []),
    ...(assetsStatus === 'error' ? [{ text: 'Não foi possível ler os sons do Liber Azathoth.', onRetry: () => void loadAssets() }] : []),
    ...(isLive && sceneError ? [{ text: sceneError }] : []),
    ...(isLive && skipped !== null ? [{ text: isSkippedMissing ? missingFileMessage(skipped) : `Não foi possível tocar "${skipped}" na playlist.` }] : []),
    ...(isLive && (playlistsStatus === 'error' || scenesStatus === 'error')
      ? [{ text: 'Não foi possível ler as playlists ou as cenas. Tente de novo pelo Preparo.' }]
      : []),
    ...notices
  ]

  const loopRow = (asset: Asset) => {
    const playing = playingIds.has(asset.id)
    return (
      <div key={asset.id} className="loop-row">
        <button type="button" className="loop-button" aria-pressed={playing} title={asset.title} onClick={() => toggleLoop(asset)}>
          {playing ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
          <span className="loop-title">{asset.title}</span>
        </button>
        <VolumeSlider
          label={`Volume de ${asset.title}`}
          value={asset.volume}
          onChange={(volume) => void changeVolume(asset, volume)}
        />
      </div>
    )
  }
  const loopList = (
    <section className="soundboard-loops" aria-label="Loops">
      {loops.length === 0 && assetsStatus === 'ready' && <p className={isLive ? 'hint' : 'empty-state'}>Nenhum loop. Importe músicas ou ambientes no Liber Azathoth.</p>}
      {loops.map(({ type, group }) => (
        isLive ? group.map(loopRow) : (
          <div key={type} className="loop-group">
            <h3>{type === 'music' ? 'Música' : 'Ambiente'}</h3>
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
              aria-label="Filtrar efeitos por tag"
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
          {isLive && <p className="loops-on">{loopsOn > 0 && <><PiPlayFill aria-hidden="true" />{loopsOn} {loopsOn === 1 ? 'loop tocando' : 'loops tocando'}</>}</p>}
        </div>
        <section className="soundboard-grid" aria-label="Efeitos">
          {oneShots.length === 0 && assetsStatus === 'ready' && <p className={isLive ? 'hint' : 'empty-state'}>Nenhum efeito. Importe no Liber Azathoth.</p>}
          {visible.map((asset, i) => (
            <button
              key={asset.id}
              type="button"
              className={`sfx-button ${playingIds.has(asset.id) ? 'is-playing' : ''}`}
              title={asset.title}
              aria-keyshortcuts={effectKey(i)}
              onClick={() => fire(asset)}
            >
              <span className="sfx-title">{asset.title}</span>
              {effectKey(i) && <kbd aria-hidden="true">{effectKey(i)}</kbd>}
            </button>
          ))}
        </section>
      </div>
    </div>
  )
}
