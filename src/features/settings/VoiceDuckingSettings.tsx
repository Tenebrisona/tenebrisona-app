import { useState } from 'react'
import { saveVoiceDucking, useVoiceDuckingStore } from '../../audio/voice-ducking.store'
import type { DuckingSettings } from '../../audio/ducking-sidechain'
import { DUCKING_REDUCTION_DB, DUCKING_THRESHOLD_DB } from '../../shared/types/settings.types'
import './voice-ducking-settings.css'

type Range = { min: number; max: number }

const SLIDERS: { key: 'reductionDb' | 'thresholdDb'; label: string; range: Range }[] = [
  { key: 'reductionDb', label: 'Quanto a música baixa', range: DUCKING_REDUCTION_DB },
  { key: 'thresholdDb', label: 'Volume que conta como fala', range: DUCKING_THRESHOLD_DB }
]

export default function VoiceDuckingSettings() {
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
      <h3 id="settings-ducking">Música e voz</h3>
      <label className="ducking-toggle">
        <input type="checkbox" checked={settings.enabled} onChange={(e) => change({ enabled: e.target.checked })} />
        Baixar a música quando falo ao microfone
      </label>
      {SLIDERS.map(({ key, label, range }) => (
        <label key={key} className="ducking-slider">
          <span>{label}</span>
          <output className="numeric" aria-hidden="true">{settings[key]} dB</output>
          <input
            type="range"
            aria-label={label}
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
      <p className="hint">
        Se a música não baixar, diminua o volume que conta como fala. Se ela baixar sem ninguém falar, aumente. Efeitos
        e sons de loucura não mudam.
      </p>
      {failed && (
        <p className="message is-error" role="alert">O ajuste está valendo, mas não foi salvo. Ao reabrir o app, volta o anterior.</p>
      )}
    </section>
  )
}
