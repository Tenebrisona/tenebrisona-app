import { useEffect, useState } from 'react'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { EffectTooLongError } from '../../audio/effect-limit'
import { usePlayingIds } from '../../audio/usePlayingIds'
import { saveAssetVolume, useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { useScenesStore } from '../../state/scenes.store'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import { useSessionLog } from '../investigations/useSessionLog'
import { useHotkeys } from '../../shared/ui/use-hotkeys'
import type { SessionMode } from '../../state/audio.store'
import type { Asset } from '../../shared/types/investigation.types'
import { filterByTag, tagFilters } from './tag-filter'
import type { TagFilter } from './tag-filter'
import PlaylistStrip from './PlaylistStrip'
import SceneStrip from './SceneStrip'
import { useScenePlayer } from './scene-player'
import { usePlaylistState } from './playlist-playback'
import './soundboard.css'
import './decks.css'

/**
 * Soundboard — Playlists e Soundboard Imersivo (Dentro da Investigação)
 *
 * Loops (music and ambience) on one side, one-shots on the other. Each one-shot
 * ducks the loops while it plays. Ao Vivo has bigger buttons, and the number
 * keys fire the first nine effects in sight.
 */
export default function Soundboard({ mode }: { mode: SessionMode }) {
  const assets = useAudioStore((s) => s.assets)
  const assetsStatus = useAudioStore((s) => s.assetsStatus)
  const loadAssets = useAudioStore((s) => s.loadAssets)
  const playingIds = usePlayingIds()
  const { log } = useSessionLog()
  const { skipped } = usePlaylistState()
  const playlistsStatus = usePlaylistsStore((s) => s.status)
  const scenesStatus = useScenesStore((s) => s.status)
  const sceneError = useScenePlayer((s) => s.error)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<TagFilter>('all')

  useEffect(() => {
    void AssetPlayer.preload(assets.filter((asset) => asset.type === 'sfx' || asset.type === 'voice'))
    return () => AssetPlayer.cancelPreload()
  }, [assets])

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
      setError(`Não foi possível tocar "${asset.title}". O arquivo pode ter sido movido ou estar em um formato não suportado.`)
    }
  }

  const toggleLoop = (asset: Asset) => {
    if (playingIds.has(asset.id)) {
      AssetPlayer.stopLoop(asset.id)
      return
    }
    void attempt(asset, async () => {
      if (await AssetPlayer.startLoop(asset)) log('track_played', { assetId: asset.id, title: asset.title })
    })
  }

  const fire = (asset: Asset) => {
    void attempt(asset, async () => {
      if (await AssetPlayer.fire(asset)) log('sfx_fired', { assetId: asset.id, title: asset.title })
    })
  }

  const changeVolume = async (asset: Asset, volume: number) => {
    setError(null)
    AssetPlayer.setVolume(asset.id, volume)
    try {
      await saveAssetVolume(asset, volume)
    } catch (cause) {
      console.error('[Soundboard]', cause)
      AssetPlayer.setVolume(asset.id, asset.volume)
      setError(`Não foi possível salvar o volume de "${asset.title}".`)
    }
  }

  const oneShots = assets.filter((asset) => asset.type === 'sfx' || asset.type === 'voice')
  const filters = tagFilters(oneShots)
  const filter = filters.some(({ value }) => value === selected) ? selected : 'all'
  const visible = filterByTag(oneShots, filter)
  useHotkeys(Object.fromEntries(visible.slice(0, 9).map((asset, i) => [String(i + 1), () => fire(asset)])))

  const loopGroup = (title: string, type: Asset['type']) => {
    const group = assets.filter((asset) => asset.type === type)
    if (group.length === 0) return null
    return (
      <>
        <h4>{title}</h4>
        {group.map((asset) => {
          const playing = playingIds.has(asset.id)
          return (
            <div key={asset.id} className="loop-row">
              <button className="loop-button" aria-pressed={playing} onClick={() => toggleLoop(asset)}>
                <span aria-hidden="true">{playing ? '■' : '▶'}</span>
                {asset.title}
              </button>
              <VolumeSlider
                label={`Volume de ${asset.title}`}
                value={asset.volume}
                onChange={(volume) => void changeVolume(asset, volume)}
              />
            </div>
          )
        })}
      </>
    )
  }

  return (
    <div className={`feature-soundboard is-${mode}`}>
      {error && <p className="soundboard-error" role="alert">{error}</p>}
      {assetsStatus === 'error' && (
        <div className="soundboard-error" role="alert">
          <p>Não foi possível ler os sons do Liber Azathoth.</p>
          <button type="button" onClick={() => void loadAssets()}>Tentar de novo</button>
        </div>
      )}
      {assetsStatus === 'ready' && assets.length === 0 && <p>Nenhum som ainda. Importe seus arquivos no Liber Azathoth.</p>}
      {mode === 'live' && skipped !== null && (
        <p className="soundboard-error" role="alert">Não foi possível tocar "{skipped}" na playlist.</p>
      )}
      {mode === 'live' && sceneError && <p className="soundboard-error" role="alert">{sceneError}</p>}
      {mode === 'live' && (playlistsStatus === 'error' || scenesStatus === 'error') && (
        <p className="soundboard-error" role="alert">Não foi possível ler as playlists ou as cenas. Tente de novo pelo Preparo.</p>
      )}
      {mode === 'live' && (
        <div className="live-strip">
          <SceneStrip />
          <PlaylistStrip />
        </div>
      )}
      <div className="soundboard-columns">
        <section className="soundboard-loops" aria-label="Loops">
          {loopGroup('Música', 'music')}
          {loopGroup('Ambiente', 'ambience')}
        </section>
        <div>
          {filters.length > 0 && (
            <div className="soundboard-filters" role="group" aria-label="Filtrar efeitos por tag">
              {filters.map(({ value, label }) => (
                <button key={value} aria-pressed={filter === value} onClick={() => setSelected(value)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <section className="soundboard-grid" aria-label="Efeitos">
            {visible.map((asset, i) => (
              <button
                key={asset.id}
                className={`sfx-button ${playingIds.has(asset.id) ? 'is-playing' : ''}`}
                aria-keyshortcuts={i < 9 ? String(i + 1) : undefined}
                onClick={() => fire(asset)}
              >
                <span>{asset.title}</span>
                {i < 9 && <kbd aria-hidden="true">{i + 1}</kbd>}
              </button>
            ))}
          </section>
        </div>
      </div>
    </div>
  )
}
