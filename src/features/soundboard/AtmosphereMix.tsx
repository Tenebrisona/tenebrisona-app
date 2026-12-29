import { useEffect, useRef, useState } from 'react'
import { PiLightningFill, PiMusicNotesFill, PiPauseFill, PiSlidersHorizontalBold, PiSpeakerSlashFill, PiWavesBold } from 'react-icons/pi'
import { hasMythosLevel, layerMix, mixSignal, musicSourceOf, PREPARED_MIX } from '../../state/continuous-scene'
import type { LiveMix } from '../../state/continuous-scene'
import { useAudioStore } from '../../state/audio.store'
import { useMythosStore } from '../../state/mythos.store'
import type { ContinuousScene, SceneLayer } from '../../shared/types/investigation.types'
import VolumeSlider from '../../shared/ui/volume-slider/volume-slider'
import { levelsLabel } from './scene-form'
import { remixAtmosphere, strikeSting, useAtmosphere } from './scene-player'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './atmosphere-mix.css'

const PANEL_ID = 'atmosphere-mix'
const OPEN_LABELS = { prepared: 'live.mixTitle', changed: 'live.mixChanged', paused: 'live.mixPaused' } as const

/** AtmosphereMix — the scene that is on, layer by layer, in a panel over Ao Vivo. The button never changes its size. */
export default function AtmosphereMix() {
  useLocale()
  const { scene, mix } = useAtmosphere()
  const [isOpen, setIsOpen] = useState(false)
  const openerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const signal = scene ? mixSignal(scene, mix) : 'prepared'

  // Before the keys of the session: this Esc must not cancel the scene that is on
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !panelRef.current?.matches(':popover-open')) return
      event.preventDefault()
      panelRef.current?.hidePopover()
      openerRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [isOpen])

  // The scene may end by itself, or by a key
  useEffect(() => {
    if (!scene) panelRef.current?.hidePopover()
  }, [scene])

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        className="now-button mix-atmosphere"
        popoverTarget={PANEL_ID}
        aria-expanded={isOpen}
        aria-controls={PANEL_ID}
        aria-label={signal === 'prepared' ? t('live.mix') : t(OPEN_LABELS[signal])}
        title={t(scene ? OPEN_LABELS[signal] : 'live.mixIdle')}
        disabled={!scene}
      >
        <PiSlidersHorizontalBold aria-hidden="true" />
        {signal !== 'prepared' && <span className="mix-mark" aria-hidden="true">{signal === 'paused' && <PiPauseFill />}</span>}
      </button>
      {/* In the top layer: it moves nothing. A click outside closes it and still does its own work */}
      <div
        ref={panelRef}
        id={PANEL_ID}
        className="atmosphere-panel"
        popover="auto"
        role="group"
        aria-label={t('live.mix')}
        // Before the first frame of the panel, for it to never show up empty
        onBeforeToggle={({ newState }) => newState === 'open' && setIsOpen(true)}
        onToggle={({ newState }) => {
          setIsOpen(newState === 'open')
          // A click on nothing would leave the keyboard nowhere
          if (newState === 'closed' && document.activeElement === document.body) openerRef.current?.focus()
        }}
      >
        {scene && isOpen && <MixPanel scene={scene} mix={mix} isPrepared={signal === 'prepared'} />}
      </div>
    </>
  )
}

function MixPanel({ scene, mix, isPrepared }: { scene: ContinuousScene; mix: LiveMix; isPrepared: boolean }) {
  const assets = useAudioStore((s) => s.assets)
  const level = useMythosStore((s) => s.level)
  const isVacuum = useMythosStore((s) => s.isVacuum)
  const titleOf = (id: number) => assets.find((asset) => asset.id === id)?.title
  const known = (list: readonly SceneLayer[]) => list.filter(({ asset_id }) => titleOf(asset_id) !== undefined)
  const stems = musicSourceOf(scene) === 'stems' ? known(scene.music_stems) : []
  const layers = [...known(scene.ambience_layers), ...stems]
  const stings = known(scene.stings).filter(({ enabled }) => enabled === 1)

  return (
    <>
      <h3 className="has-rule">{t('live.mixOf', { name: scene.name })}</h3>
      <div className="mix-intensity">
        <VolumeSlider label={t('live.intensity')} caption={<span>{t('live.intensity')}</span>} value={mix.intensity} onChange={(intensity) => remixAtmosphere({ intensity })} />
        <p className="hint">{t('live.intensityHint')}</p>
      </div>
      <h4>{t('live.layers')}</h4>
      {layers.length === 0 && <p className="hint">{t('live.noLayers')}</p>}
      {layers.map((layer) => {
        const { volume, isOn } = layerMix(layer, mix)
        const title = titleOf(layer.asset_id)!
        const change = (next: Partial<typeof mix.layers[number]>) => remixAtmosphere({ layers: { ...mix.layers, [layer.asset_id]: { volume, isOn, ...next } } })
        const Icon = isOn ? (stems.includes(layer) ? PiMusicNotesFill : PiWavesBold) : PiSpeakerSlashFill
        return (
          <div key={layer.asset_id} className={`mix-row ${isOn ? '' : 'is-off'}`}>
            <button type="button" className="is-icon" aria-pressed={isOn} aria-label={t('live.layerOn', { title })} title={t('live.layerOn', { title })} onClick={() => change({ isOn: !isOn })}>
              <Icon aria-hidden="true" />
            </button>
            <p className="mix-name">
              <span title={title}>{title}</span>
              {/* Its line is always there */}
              <span className="mix-note">
                {isOn ? !hasMythosLevel(layer.levels_mask, level) && t('live.layerElsewhere', { levels: levelsLabel(layer.levels_mask) ?? '' }) : t('live.layerOff')}
              </span>
            </p>
            <VolumeSlider label={t('live.layerVolume', { title })} value={volume} onChange={(next) => change({ volume: next })} />
          </div>
        )
      })}
      {stings.length > 0 && (
        <>
          <div className="mix-stings-bar">
            <h4>{t('live.stings')}</h4>
            <button type="button" aria-pressed={mix.areStingsPaused} onClick={() => remixAtmosphere({ areStingsPaused: !mix.areStingsPaused })}>
              <PiPauseFill aria-hidden="true" />{t('live.pauseStings')}
            </button>
          </div>
          <ul className="mix-stings" aria-label={t('live.stings')}>
            {stings.map(({ asset_id, levels_mask }) => {
              const title = titleOf(asset_id)!
              const levels = levelsLabel(levels_mask)
              return (
                <li key={asset_id}>
                  <button type="button" disabled={isVacuum || !hasMythosLevel(levels_mask, level)} aria-label={t('scenes.strikeNamed', { title })} title={isVacuum ? t('live.stingsWait') : title} onClick={() => strikeSting(asset_id)}>
                    <PiLightningFill aria-hidden="true" /><span>{title}{levels && ` (${levels})`}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      <p className="hint">{t('live.mixNote')}</p>
      {/* Not disabled, which would drop the focus of who just pressed it */}
      <button type="button" className="mix-restore" aria-disabled={isPrepared} onClick={() => !isPrepared && remixAtmosphere(PREPARED_MIX)}>{t('live.mixRestore')}</button>
    </>
  )
}
