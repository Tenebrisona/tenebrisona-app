import { useState } from 'react'
import { saveVoiceDucking, useVoiceDuckingStore } from '../../audio/voice-ducking.store'
import type { DuckingSettings } from '../../audio/ducking-sidechain'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { DUCKING_REDUCTION_DB, DUCKING_THRESHOLD_DB } from '../../shared/types/settings.types'
import './voice-ducking-settings.css'

type Range = { min: number; max: number }

const SLIDERS: { key: 'reductionDb' | 'thresholdDb'; label: 'settings.duckingReduction' | 'settings.duckingThreshold'; range: Range }[] = [
  { key: 'reductionDb', label: 'settings.duckingReduction', range: DUCKING_REDUCTION_DB },
  { key: 'thresholdDb', label: 'settings.duckingThreshold', range: DUCKING_THRESHOLD_DB }
]

export default function VoiceDuckingSettings() {
  useLocale()
  const settings = useVoiceDuckingStore()
  const [failed, setFailed] = useState(false)

  const change = (next: Partial<DuckingSettings>) => {
    saveVoiceDucking(next).then(
      () => setFailed(false),
      (cause: unknown) => {
        console.error('[VoiceDuckingSettings]', cause)
        setFailed(true)
      }
    )
  }

  return (
    <section aria-labelledby="settings-ducking">
      <h3 id="settings-ducking">{t('settings.ducking')}</h3>
      <label className="ducking-toggle">
        <input type="checkbox" checked={settings.enabled} onChange={(e) => change({ enabled: e.target.checked })} />
        {t('settings.duckingToggle')}
      </label>
      {SLIDERS.map(({ key, label, range }) => (
        <label key={key} className="ducking-slider">
          <span>{t(label)}</span>
          <output className="numeric" aria-hidden="true">{settings[key]} dB</output>
          <input
            type="range"
            aria-label={t(label)}
            aria-valuetext={`${settings[key]} dB`}
            min={range.min}
            max={range.max}
            step={1}
            value={settings[key]}
            disabled={!settings.enabled}
            onChange={(e) => change({ [key]: Number(e.target.value) })}
          />
        </label>
      ))}
      <p className="hint">{t('settings.duckingHint')}</p>
      {failed && (
        <p className="message is-error" role="alert">{t('settings.duckingNotSaved')}</p>
      )}
    </section>
  )
}
