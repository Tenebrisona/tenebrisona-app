import { useState } from 'react'
import { PiLightningFill, PiPlayFill, PiPlusBold, PiStopFill, PiXBold } from 'react-icons/pi'
import { useAssetPreview } from '../../audio/useAssetPreview'
import { useAudioStore } from '../../state/audio.store'
import { usePlaylistsStore } from '../../state/playlists.store'
import { mythosName, MYTHOS_NUMERALS } from '../../shared/game-labels'
import { missingFileMessage } from '../../shared/missing-file'
import { SCENE_CROSSFADE_MS, SCENE_MAX_LAYERS, SCENE_MAX_STINGS, SCENE_MUSIC_MODES } from '../../shared/types/investigation.types'
import type { Asset, SceneLayer, SceneMusicMode } from '../../shared/types/investigation.types'
import type { MythosLevel } from '../../shared/types/audio.types'
import MissingBadge from '../../shared/ui/missing-badge/missing-badge'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import { STING_PACES, toggleLayer } from './continuous-form'
import type { ContinuousDraft, ContinuousField } from './continuous-form'
import { formatSeconds } from './scene-form'
import SoundField from './SoundField'
import SoundIcon from './SoundIcon'
import SoundPickerModal from './SoundPickerModal'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type ContinuousFieldsProps = {
  draft: ContinuousDraft
  /** What may be chosen: the library. */
  sounds: Asset[]
  idOf: (field: ContinuousField) => string
  invalid: { field: ContinuousField; problemId: string } | null
  onEdit: (change: Partial<ContinuousDraft>) => void
}

/** ContinuousFields — an atmosphere in the form of a scene: its music, its ambiences and its stings. */
export default function ContinuousFields({ draft, sounds, idOf, invalid, onEdit }: ContinuousFieldsProps) {
  useLocale()
  const playlists = usePlaylistsStore((s) => s.playlists)
  const checkFiles = useAudioStore((s) => s.checkFiles)
  const [failed, setFailed] = useState<Asset | null>(null)
  const [picking, setPicking] = useState<'layers' | 'stings' | null>(null)
  const { playingId, toggle, stop } = useAssetPreview((asset) => {
    void checkFiles()
    setFailed(asset)
  })
  const { musicMode, playlistId, musicId, musicVolume, level, crossfadeMs, layers, stings, minWait, maxWait } = draft
  const music = sounds.find(({ id }) => id === musicId) ?? null
  const describe = (field: ContinuousField) => ({
    id: idOf(field),
    ...(invalid?.field === field && { 'aria-invalid': true, 'aria-describedby': invalid.problemId })
  })

  /** At the volume that it has in the scene. */
  const listen = (asset: Asset, volume: number) => {
    setFailed(null)
    void toggle({ ...asset, volume: asset.volume * volume })
  }
  const strike = () => {
    const pool = stings.filter(({ enabled }) => enabled === 1)
    const { asset_id, volume } = pool[Math.floor(Math.random() * pool.length)]
    const asset = sounds.find(({ id }) => id === asset_id)
    if (!asset) return
    // The same one again starts over, and does not stop
    stop()
    listen(asset, volume)
  }
  const pick = (kind: 'layers' | 'stings') => {
    stop()
    setPicking(kind)
  }
  const list = (kind: 'layers' | 'stings') => draft[kind].length > 0 && (
    <ul className="layer-list">
      {draft[kind].map((layer) => {
        const asset = sounds.find(({ id }) => id === layer.asset_id)
        return asset && (
          <LayerRow
            key={asset.id}
            asset={asset}
            layer={layer}
            isPlaying={playingId === asset.id}
            onListen={() => listen(asset, layer.volume)}
            onChange={(change) => onEdit({ [kind]: draft[kind].map((one) => (one === layer ? { ...layer, ...change } : one)) })}
            onRemove={() => onEdit({ [kind]: toggleLayer(draft[kind], asset.id) })}
          />
        )
      })}
    </ul>
  )

  return (
    <>
      <fieldset className="scene-part">
        <legend>{t('scenes.music')}</legend>
        <div className="scene-music">
          <select aria-label={t('scenes.musicMode')} value={musicMode} onChange={(e) => onEdit({ musicMode: e.target.value as SceneMusicMode })}>
            {SCENE_MUSIC_MODES.map((mode) => <option key={mode} value={mode}>{t(`scenes.music_${mode}`)}</option>)}
          </select>
          {musicMode === 'playlist' && (
            <select {...describe('playlist')} aria-label={t('scenes.playlist')} value={playlistId ?? ''} onChange={(e) => onEdit({ playlistId: e.target.value === '' ? null : Number(e.target.value) })}>
              <option value="">{t(playlists.length === 0 ? 'scenes.noPlaylists' : 'scenes.choosePlaylist')}</option>
              {playlists.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          )}
          {musicMode === 'track' && (
            <SoundField
              id={idOf('music')}
              label={t('scenes.track')}
              sounds={sounds.filter(({ type }) => type === 'music')}
              value={music}
              problemId={invalid?.field === 'music' ? invalid.problemId : undefined}
              onChange={({ id }) => onEdit({ musicId: id })}
            />
          )}
          {(musicMode === 'playlist' || musicMode === 'track') && (
            <VolumeSlider label={t('scenes.musicVolume')} value={musicVolume} onChange={(volume) => onEdit({ musicVolume: volume })} />
          )}
        </div>
        <div className="scene-pair">
          <label>
            {t('scenes.level')}
            <select value={level ?? ''} onChange={(e) => onEdit({ level: e.target.value === '' ? null : (Number(e.target.value) as MythosLevel) })}>
              <option value="">{t('scenes.keepLevel')}</option>
              {([1, 2, 3] as const).map((option) => <option key={option} value={option}>{t('sounds.levelOption', { numeral: MYTHOS_NUMERALS[option], name: mythosName(option) })}</option>)}
            </select>
          </label>
          <label>
            {t('scenes.crossfade')}
            <span className="scene-range">
              <input
                type="range"
                min={SCENE_CROSSFADE_MS.min}
                max={SCENE_CROSSFADE_MS.max}
                step={500}
                value={crossfadeMs}
                aria-valuetext={t('scenes.seconds', { seconds: formatSeconds(crossfadeMs) })}
                onChange={(e) => onEdit({ crossfadeMs: Number(e.target.value) })}
              />
              <output className="numeric" aria-hidden="true">{t('scenes.seconds', { seconds: formatSeconds(crossfadeMs) })}</output>
            </span>
          </label>
        </div>
      </fieldset>

      <fieldset className="scene-part">
        <legend>{t('scenes.layers')}</legend>
        <p className="hint">{t('scenes.layersHint')}</p>
        {list('layers')}
        <button type="button" className="scene-add" onClick={() => pick('layers')}><PiPlusBold aria-hidden="true" />{t('scenes.addLayers')}</button>
      </fieldset>

      <fieldset className="scene-part">
        <legend>{t('scenes.stings')}</legend>
        <p className="hint">{t('scenes.stingsHint')}</p>
        {list('stings')}
        <div className="scene-pace">
          <button type="button" className="scene-add" onClick={() => pick('stings')}><PiPlusBold aria-hidden="true" />{t('scenes.addStings')}</button>
          {stings.length > 0 && (
            <button type="button" disabled={!stings.some(({ enabled }) => enabled === 1)} onClick={strike}><PiLightningFill aria-hidden="true" />{t('scenes.tryStrike')}</button>
          )}
        </div>
        {stings.length > 0 && (
          <div className="scene-pace">
            <div className="segments" role="group" aria-label={t('scenes.pace')}>
              {STING_PACES.map(({ id, min, max }) => (
                <button key={id} type="button" aria-pressed={minWait === String(min) && maxWait === String(max)} title={t('scenes.paceRange', { min, max })} onClick={() => onEdit({ minWait: String(min), maxWait: String(max) })}>
                  {t(`scenes.pace_${id}`)}
                </button>
              ))}
            </div>
            <span className="scene-wait-range">
              {t('scenes.every')}{' '}
              <input {...describe('min')} type="text" inputMode="decimal" maxLength={5} autoComplete="off" aria-label={t('scenes.minWait')} value={minWait} onChange={(e) => onEdit({ minWait: e.target.value })} />
              {' '}{t('scenes.to')}{' '}
              <input {...describe('max')} type="text" inputMode="decimal" maxLength={5} autoComplete="off" aria-label={t('scenes.maxWait')} value={maxWait} onChange={(e) => onEdit({ maxWait: e.target.value })} />
              {' '}s
            </span>
          </div>
        )}
      </fieldset>

      {failed && (
        <p className="message is-error" role="alert">
          {sounds.find(({ id }) => id === failed.id)?.missing_flag === 1 ? missingFileMessage(failed.title) : t('sounds.playFailed', { title: failed.title })}
        </p>
      )}
      {picking && (
        <SoundPickerModal
          title={t(picking === 'layers' ? 'scenes.addLayers' : 'scenes.addStings')}
          sounds={sounds.filter(({ type }) => (picking === 'layers' ? type === 'ambience' : type === 'sfx' || type === 'voice'))}
          chosen={new Set(draft[picking].map(({ asset_id }) => asset_id))}
          isMany
          limit={picking === 'layers' ? SCENE_MAX_LAYERS : SCENE_MAX_STINGS}
          onPick={({ id }) => onEdit({ [picking]: toggleLayer(draft[picking], id) })}
          onClose={() => setPicking(null)}
        />
      )}
      <p className="visually-hidden" role="status">{tn('scenes.layerCount', layers.length)}, {tn('scenes.stingCount', stings.length)}</p>
    </>
  )
}

type LayerRowProps = {
  asset: Asset
  layer: SceneLayer
  isPlaying: boolean
  onListen: () => void
  onChange: (change: Partial<SceneLayer>) => void
  onRemove: () => void
}

function LayerRow({ asset, layer, isPlaying, onListen, onChange, onRemove }: LayerRowProps) {
  const { title, type, missing_flag } = asset
  return (
    <li className={layer.enabled === 1 ? '' : 'is-off'}>
      <label className="layer-name">
        <input type="checkbox" aria-label={t('scenes.layerOn', { title })} checked={layer.enabled === 1} onChange={(e) => onChange({ enabled: e.target.checked ? 1 : 0 })} />
        <SoundIcon type={type} />
        <span title={title}>{title}</span>
        {missing_flag === 1 && <MissingBadge />}
      </label>
      <VolumeSlider label={t('scenes.layerVolume', { title })} value={layer.volume} onChange={(volume) => onChange({ volume })} />
      <button type="button" className="is-icon" aria-label={t(isPlaying ? 'picker.stop' : 'picker.listen', { title })} disabled={missing_flag === 1 && !isPlaying} onClick={onListen}>
        {isPlaying ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
      </button>
      <button type="button" className="is-icon" aria-label={t('sounds.removeNamed', { name: title })} onClick={onRemove}><PiXBold aria-hidden="true" /></button>
    </li>
  )
}
