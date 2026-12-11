import { useId, useState } from 'react'
import { PiArrowCounterClockwiseBold, PiPlayFill, PiStopFill } from 'react-icons/pi'
import { ASSET_SOUND_RANGES, DEFAULT_ASSET_SOUND, FILTER_TYPES, RETRIGGER_MODES } from '../../shared/asset-sound'
import type { AssetSound } from '../../shared/asset-sound'
import { NO_MOTION, SPATIAL_PATHS } from '../../shared/spatial'
import type { SpatialPath } from '../../shared/spatial'
import { formatNumber, t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { ACOUSTIC_PRESET_IDS, acousticPresetOf, applyAcousticPreset } from '../../audio/acoustic-presets'
import { speedOf } from '../../audio/asset-chain'
import { FILTER_START_HZ, hzToSlider, isOriginalSound, sliderToHz } from './editor'
import './sound-shaping.css'

const FILTER_LABELS = {
  off: 'editor.filterOff', lowpass: 'editor.filterLowpass', bandpass: 'editor.filterBandpass', highpass: 'editor.filterHighpass'
} as const
const HZ_LABELS = { lowpass: 'editor.hzLowpass', bandpass: 'editor.hzBandpass', highpass: 'editor.hzHighpass' } as const
const RETRIGGER_LABELS = {
  overlap: 'editor.retriggerOverlap', restart: 'editor.retriggerRestart', toggle: 'editor.retriggerToggle'
} as const

const signed = (value: number) => formatNumber(value, { signDisplay: 'exceptZero' })
const fadeText = (ms: number) =>
  ms === 0 ? t('editor.noFade') : t('editor.seconds', { value: formatNumber(ms / 1000, { minimumFractionDigits: 1 }) })
const jitterText = (value: number, key: 'editor.cents' | 'editor.decibels') =>
  value === 0 ? t('editor.noJitter') : t(key, { value: formatNumber(value) })

function pitchText(sound: AssetSound): string {
  const { pitch_semitones } = sound
  const speed = formatNumber(speedOf(sound), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return tn('editor.semitones', Math.abs(pitch_semitones), { value: signed(pitch_semitones), speed })
}

const amountText = (value: number) => (value === 0 ? t('editor.noFade') : `${Math.round(value * 100)}%`)

const sideJitterText = (value: number) =>
  value === 0 ? t('editor.noJitter') : t('editor.shaping.panUpTo', { percent: `${Math.round(value * 100)}%` })

function panText(pan: number): string {
  if (pan === 0) return t('editor.panCenter')
  const percent = `${Math.round(Math.abs(pan) * 100)}%`
  return pan < 0 ? t('editor.panLeft', { percent }) : t('editor.panRight', { percent })
}

type SoundShapingProps = {
  sound: AssetSound
  /** Effects and voices are fired; the others loop. */
  isEffect: boolean
  isPlaying: boolean
  /** Plays or stops the draft. Null while the file cannot be heard. */
  onListen: (() => void) | null
  onChange: (sound: AssetSound) => void
}

/** How the app plays the sound: the file never changes. */
export default function SoundShaping({ sound, isEffect, isPlaying, onListen, onChange }: SoundShapingProps) {
  useLocale()
  const id = useId()
  const isOriginal = isOriginalSound(sound)
  const [isOpen, setIsOpen] = useState(!isOriginal)
  const change = (changes: Partial<AssetSound>) => onChange({ ...sound, ...changes })
  const { filter_type } = sound
  const preset = acousticPresetOf(sound, { isEffect })

  return (
    <details className="sound-shaping" open={isOpen} onToggle={(e) => setIsOpen(e.currentTarget.open)}>
      <summary>
        <span>{t('editor.sound')}</span>
        <span className="badge">{isOriginal ? t('editor.soundOriginal') : t('editor.soundCustom')}</span>
      </summary>
      <div className="sound-shaping-body">
        <div className="sound-shaping-choice" role="group" aria-labelledby={`${id}-presets`} aria-describedby={`${id}-presets-hint`}>
          <span id={`${id}-presets`}>{t('editor.shaping.presets')}</span>
          <div className="sound-shaping-presets">
            {ACOUSTIC_PRESET_IDS.map((presetId) => (
              <button
                key={presetId}
                type="button"
                aria-pressed={presetId === preset}
                onClick={() => presetId !== preset && onChange(applyAcousticPreset(sound, presetId, { isEffect }))}
              >
                {t(`editor.shaping.${presetId}`)}
              </button>
            ))}
          </div>
          <p id={`${id}-presets-hint`} className="hint">{t(isEffect ? 'editor.shaping.hintEffect' : 'editor.shaping.hintLoop')}</p>
        </div>
        <Slider
          name="fade_in_ms" label={t('editor.fadeIn')} text={fadeText(sound.fade_in_ms)}
          {...ASSET_SOUND_RANGES.fade_in_ms} step={100} value={sound.fade_in_ms}
          onChange={(fade_in_ms) => change({ fade_in_ms })}
        />
        <Slider
          name="fade_out_ms" label={t('editor.fadeOut')} text={fadeText(sound.fade_out_ms)}
          {...ASSET_SOUND_RANGES.fade_out_ms} step={100} value={sound.fade_out_ms}
          onChange={(fade_out_ms) => change({ fade_out_ms })}
        />
        {!isEffect && sound.fade_out_ms > 0 && <p className="hint is-wide">{t('editor.loopFadeHint')}</p>}
        <Slider
          name="pitch_semitones" label={t('editor.pitch')} text={pitchText(sound)}
          {...ASSET_SOUND_RANGES.pitch_semitones} step={1} value={sound.pitch_semitones} hasCenter
          onChange={(pitch_semitones) => change({ pitch_semitones })}
        />
        <Slider
          name="pan" label={t('editor.pan')} text={panText(sound.pan)}
          {...ASSET_SOUND_RANGES.pan} step={0.1} value={sound.pan} hasCenter
          onChange={(pan) => change({ pan })}
        />
        {sound.spatial_path !== 'off' && <p className="hint is-wide">{t('editor.spatialSideHint')}</p>}
        <label className="sound-shaping-path is-wide">
          <span>{t('editor.spatialPath')}</span>
          <select
            value={sound.spatial_path}
            onChange={(e) => {
              const spatial_path = e.target.value as SpatialPath
              change(spatial_path === 'off' ? NO_MOTION : { spatial_path })
            }}
          >
            {SPATIAL_PATHS.map((path) => <option key={path} value={path}>{t(`sounds.spatial_${path}`)}</option>)}
          </select>
        </label>
        {sound.spatial_path !== 'off' && (
          <>
            <Slider
              name="spatial_depth" label={t('editor.spatialDepth')} text={`${Math.round(sound.spatial_depth * 100)}%`}
              {...ASSET_SOUND_RANGES.spatial_depth} step={0.05} value={sound.spatial_depth}
              onChange={(spatial_depth) => change({ spatial_depth })}
            />
            <Slider
              name="spatial_speed" label={t('editor.spatialSpeed')}
              text={`${formatNumber(sound.spatial_speed, { minimumFractionDigits: 1 })}×`}
              {...ASSET_SOUND_RANGES.spatial_speed} step={0.1} value={sound.spatial_speed}
              onChange={(spatial_speed) => change({ spatial_speed })}
            />
          </>
        )}
        <Slider
          name="room_mix" label={t('editor.shaping.room')} text={amountText(sound.room_mix)}
          {...ASSET_SOUND_RANGES.room_mix} step={0.05} value={sound.room_mix}
          onChange={(room_mix) => change({ room_mix })}
        />
        <Slider
          name="vintage" label={t('editor.shaping.vintage')} text={amountText(sound.vintage)}
          {...ASSET_SOUND_RANGES.vintage} step={0.05} value={sound.vintage}
          onChange={(vintage) => change({ vintage })}
        />

        <div className="sound-shaping-choice" role="group" aria-labelledby={`${id}-filter`}>
          <span id={`${id}-filter`}>{t('editor.filter')}</span>
          <div className="segments">
            {FILTER_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={type === filter_type}
                onClick={() => type !== filter_type && change({ filter_type: type, filter_hz: FILTER_START_HZ[type] })}
              >
                {t(FILTER_LABELS[type])}
              </button>
            ))}
          </div>
        </div>
        {filter_type !== 'off' && (
          <Slider
            name="filter_hz" label={t(HZ_LABELS[filter_type])} text={t('editor.hz', { value: formatNumber(sound.filter_hz) })}
            min={0} max={100} step={1} value={hzToSlider(sound.filter_hz)} isWide
            onChange={(position) => change({ filter_hz: sliderToHz(position) })}
          />
        )}

        {isEffect && (
          <>
            <Slider
              name="pitch_jitter_cents" label={t('editor.pitchJitter')} text={jitterText(sound.pitch_jitter_cents, 'editor.cents')}
              {...ASSET_SOUND_RANGES.pitch_jitter_cents} step={10} value={sound.pitch_jitter_cents}
              onChange={(pitch_jitter_cents) => change({ pitch_jitter_cents })}
            />
            <Slider
              name="volume_jitter_db" label={t('editor.volumeJitter')} text={jitterText(sound.volume_jitter_db, 'editor.decibels')}
              {...ASSET_SOUND_RANGES.volume_jitter_db} step={0.5} value={sound.volume_jitter_db}
              onChange={(volume_jitter_db) => change({ volume_jitter_db })}
            />
            <Slider
              name="pan_jitter" label={t('editor.shaping.panJitter')} text={sideJitterText(sound.pan_jitter)}
              {...ASSET_SOUND_RANGES.pan_jitter} step={0.1} value={sound.pan_jitter}
              onChange={(pan_jitter) => change({ pan_jitter })}
            />
            <div className="sound-shaping-choice" role="group" aria-labelledby={`${id}-retrigger`}>
              <span id={`${id}-retrigger`}>{t('editor.retrigger')}</span>
              <div className="segments">
                {RETRIGGER_MODES.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={mode === sound.retrigger_mode}
                    onClick={() => change({ retrigger_mode: mode })}
                  >
                    {t(RETRIGGER_LABELS[mode])}
                  </button>
                ))}
              </div>
              {sound.retrigger_mode === 'toggle' && <p className="hint">{t('editor.retriggerHint')}</p>}
            </div>
            <label className="sound-shaping-check is-wide">
              <input
                type="checkbox"
                checked={sound.duck_ambient === 1}
                onChange={(e) => change({ duck_ambient: e.target.checked ? 1 : 0 })}
              />
              {t('editor.duckAmbient')}
            </label>
          </>
        )}

        <div className="sound-shaping-actions is-wide">
          {/* The other one is out of sight while the sliders are in use */}
          <button type="button" disabled={!onListen} onClick={() => onListen?.()}>
            {isPlaying ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
            {isPlaying ? t('editor.stop') : t('editor.listen')}
          </button>
          {/* Not disabled: the focus would be lost on the button that was just pressed */}
          <button type="button" aria-disabled={isOriginal} onClick={() => !isOriginal && onChange(DEFAULT_ASSET_SOUND)}>
            <PiArrowCounterClockwiseBold aria-hidden="true" />
            {t('editor.resetSound')}
          </button>
        </div>
      </div>
    </details>
  )
}

type SliderProps = {
  name: keyof AssetSound
  label: string
  /** The value, as it is read. */
  text: string
  min: number
  max: number
  step: number
  value: number
  /** Marks the middle, where the sound is the original. */
  hasCenter?: boolean
  isWide?: boolean
  onChange: (value: number) => void
}

function Slider({ name, label, text, min, max, step, value, hasCenter, isWide, onChange }: SliderProps) {
  return (
    <label className={`sound-shaping-slider${hasCenter ? ' has-center' : ''}${isWide ? ' is-wide' : ''}`}>
      <span>{label}</span>
      <output className="numeric" aria-hidden="true">{text}</output>
      <input
        type="range"
        data-sound={name}
        aria-label={label}
        aria-valuetext={text}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}
