import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { PiCaretDownBold, PiPlayFill, PiStopFill } from 'react-icons/pi'
import { formatNumber, t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { BOUT_EFFECT_RANGES, BOUT_RHYTHMS, BOUT_SPATIAL_PATHS, boutSpatialPath } from '../../shared/psychological'
import type { BoutEffect, BoutEffectUpdate, BoutRhythm, BoutSpatialPath } from '../../shared/psychological'
import type { BoutKind } from '../../shared/types/sanity.types'
import ParamSlider from '../native-sounds/ParamSlider'
import { revealRow } from '../native-sounds/reveal'
import { hzToMuffle, moveInterval, MUFFLE_STEPS, muffleText, muffleToHz } from './bout-scale'

type BoutRowProps = {
  /** Its result in 1D10. */
  number: number
  name: string
  bout: BoutEffect
  /** What plays in it now, in a few words. */
  summary: ReactNode
  isPlaying: boolean
  isOpen: boolean
  isLocked: boolean
  canReset: boolean
  onListen: (kind: BoutKind) => void
  onToggle: () => void
  onChange: (change: BoutEffectUpdate) => void
  onReset: () => void
  /** The musics that take the place of the soundtrack. */
  music: ReactNode
  /** One of them is on, and the soundtrack is not heard. */
  hasMusic: boolean
  /** The stings of the bout. */
  pool: ReactNode
  /** The row of its native sound. */
  appSound: ReactNode
}

/** One line for each result of the table. Everything about the bout opens under it. */
export default function BoutRow({ number, name, bout, summary, isPlaying, isOpen, isLocked, canReset, onListen, onToggle, onChange, onReset, music, hasMusic, pool, appSound }: BoutRowProps) {
  useLocale()
  const { kind } = bout
  const id = `bout-${kind}`
  return (
    <li data-bout={kind}>
      <div className="native-row bout-row">
        <button
          type="button"
          className={`is-icon ${isPlaying ? 'is-sounding' : ''}`}
          aria-label={t(isPlaying ? 'psychological.stopBout' : 'psychological.listenBout', { name })}
          onClick={() => onListen(kind)}
        >
          {isPlaying ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
        </button>
        <span className="bout-number numeric">
          <span className="visually-hidden">{t('psychological.roll')} </span>{number}
        </span>
        <p className="native-name">
          <span>{name}</span>
          <span className="hint numeric">{summary}</span>
        </p>
        <button
          type="button"
          className={`is-quiet is-icon native-more ${isOpen ? 'is-open' : ''}`}
          aria-label={t('nativeSounds.settingsOf', { name })}
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={onToggle}
        >
          <PiCaretDownBold aria-hidden="true" />
        </button>
      </div>
      {isOpen && (
        <BoutDetails id={id} label={t('nativeSounds.settingsOf', { name })}>
          {music}
          {pool}
          <div className="bout-path">
            <label htmlFor={`${id}-path`}>{t('psychological.spatialPath')}</label>
            <select
              id={`${id}-path`}
              value={bout.spatial_path}
              disabled={isLocked}
              aria-describedby={bout.spatial_path === 'auto' ? `${id}-path-auto` : undefined}
              onChange={(e) => onChange({ spatial_path: e.target.value as BoutSpatialPath })}
            >
              {BOUT_SPATIAL_PATHS.map((path) => <option key={path} value={path}>{t(`sounds.spatial_${path}`)}</option>)}
            </select>
            {bout.spatial_path === 'auto' && (
              <span id={`${id}-path-auto`} className="hint">
                {t('psychological.spatialAuto', { path: t(`sounds.spatial_${boutSpatialPath(kind, 'auto')}`) })}
              </span>
            )}
          </div>
          <section aria-labelledby={`${id}-mix`}>
            <h4 id={`${id}-mix`}>{t('psychological.mix')}</h4>
            {hasMusic && <p className="hint">{t('psychological.mixUnderMusic')}</p>}
            <div className="native-params">
              <ParamSlider
                label={t('psychological.level')}
                {...BOUT_EFFECT_RANGES.level}
                step={0.01}
                value={bout.level}
                text={percent(bout.level)}
                isLocked={isLocked}
                onChange={(level) => onChange({ level })}
              />
              <ParamSlider
                label={t('psychological.muffle')}
                min={0}
                max={MUFFLE_STEPS}
                step={1}
                value={hzToMuffle(bout.cutoff_hz)}
                text={muffleText(bout.cutoff_hz)}
                isLocked={isLocked}
                onChange={(step) => onChange({ cutoff_hz: muffleToHz(step) })}
              />
              <ParamSlider
                label={t('psychological.distortion')}
                {...BOUT_EFFECT_RANGES.distortion}
                step={0.01}
                value={bout.distortion}
                text={percent(bout.distortion)}
                isLocked={isLocked}
                onChange={(distortion) => onChange({ distortion })}
              />
            </div>
          </section>
          <section aria-labelledby={`${id}-interval`}>
            <h4 id={`${id}-interval`}>{t('psychological.interval')}</h4>
            <div className="bout-path">
              <label htmlFor={`${id}-rhythm`}>{t('psychological.rhythm')}</label>
              <select
                id={`${id}-rhythm`}
                value={bout.rhythm}
                disabled={isLocked}
                onChange={(e) => onChange({ rhythm: e.target.value as BoutRhythm })}
              >
                {BOUT_RHYTHMS.map((rhythm) => <option key={rhythm} value={rhythm}>{t(`psychological.rhythm_${rhythm}`)}</option>)}
              </select>
            </div>
            <div className="native-params">
              <ParamSlider
                label={t('psychological.firstWait')}
                {...BOUT_EFFECT_RANGES.first_wait_s}
                step={1}
                value={bout.first_wait_s}
                text={`${formatNumber(bout.first_wait_s)} s`}
                isLocked={isLocked}
                onChange={(first_wait_s) => onChange({ first_wait_s })}
              />
              {(['min_interval_s', 'max_interval_s'] as const).map((end) => (
                <ParamSlider
                  key={end}
                  label={t(`psychological.${end}`)}
                  {...BOUT_EFFECT_RANGES[end]}
                  step={1}
                  value={bout[end]}
                  text={`${formatNumber(bout[end])} s`}
                  isLocked={isLocked}
                  onChange={(seconds) => onChange(moveInterval(bout, end, seconds))}
                />
              ))}
            </div>
          </section>
          <section aria-labelledby={`${id}-app`}>
            <h4 id={`${id}-app`}>{t('psychological.appSound')}</h4>
            <p className="hint">{t('psychological.appSoundHintBout')} {t(`psychological.appBout.${kind}`)}</p>
            <ul className="bout-app-sound">{appSound}</ul>
          </section>
          <div className="actions">
            {/* Not disabled: the focus would be lost on the button that was just pressed */}
            <button type="button" aria-disabled={!canReset} aria-label={t('psychological.resetOf', { name })} onClick={() => canReset && onReset()}>
              {t('nativeSounds.reset')}
            </button>
          </div>
        </BoutDetails>
      )}
    </li>
  )
}

const percent = (value: number) => `${Math.round(value * 100)}%`

function BoutDetails({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => revealRow(panel.current), [])
  return <div ref={panel} className="native-details bout-details" id={id} role="group" aria-label={label}>{children}</div>
}
