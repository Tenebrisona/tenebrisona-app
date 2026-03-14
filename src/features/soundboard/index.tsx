import { useEffect, useState } from 'react'
import { AssetPlayer } from '../../audio/AssetPlayer'
import { EffectTooLongError } from '../../audio/effect-limit'
import { usePlayingIds } from '../../audio/usePlayingIds'
import { useAudioStore } from '../../state/audio.store'
import { useSessionLogStore } from '../investigations/session-log.store'
import { useSessionLog } from '../investigations/useSessionLog'
import type { Asset } from '../../shared/types/investigation.types'
import { filterByTag, tagFilters } from './tag-filter'
import type { TagFilter } from './tag-filter'
import './soundboard.css'

/**
 * Soundboard — Playlists e Soundboard Imersivo (Dentro da Investigação)
 *
 * Loops (music and ambience) on one side, one-shots on the other. Each one-shot
 * ducks the loops while it plays.
 */
export default function Soundboard() {
  const assets = useAudioStore((s) => s.assets)
  const playingIds = usePlayingIds()
  const { log } = useSessionLog()
  const saveError = useSessionLogStore((s) => s.saveError)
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

  const loopGroup = (title: string, type: Asset['type']) => {
    const group = assets.filter((asset) => asset.type === type)
    if (group.length === 0) return null
    return (
      <>
        <h4>{title}</h4>
        {group.map((asset) => {
          const playing = playingIds.has(asset.id)
          return (
            <button key={asset.id} className="loop-button" aria-pressed={playing} onClick={() => toggleLoop(asset)}>
              <span aria-hidden="true">{playing ? '■' : '▶'}</span>
              {asset.title}
            </button>
          )
        })}
      </>
    )
  }

  const oneShots = assets.filter((asset) => asset.type === 'sfx' || asset.type === 'voice')
  const filters = tagFilters(oneShots)
  const filter = filters.some(({ value }) => value === selected) ? selected : 'all'

  return (
    <div className="feature-soundboard">
      {error && <p className="soundboard-error" role="alert">{error}</p>}
      {saveError && <p className="soundboard-error" role="alert">{saveError}</p>}
      {assets.length === 0 && <p>Nenhum som ainda. Importe seus arquivos no Liber Azathoth.</p>}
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
            {filterByTag(oneShots, filter).map((asset) => (
              <button
                key={asset.id}
                className={`sfx-button ${playingIds.has(asset.id) ? 'is-playing' : ''}`}
                onClick={() => fire(asset)}
              >
                {asset.title}
              </button>
            ))}
          </section>
        </div>
      </div>
    </div>
  )
}
