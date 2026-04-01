import { useSyncExternalStore } from 'react'
import { VoiceModulator } from '../../audio/VoiceModulator'
import { knobsOf, VOICE_PRESETS } from '../../audio/voice-presets'
import type { VoiceKnobId } from '../../shared/types/audio.types'
import './voice.css'

const MIC_LABELS = {
  off: 'Abrir o microfone',
  starting: 'Abrindo…',
  on: 'Fechar o microfone',
  failed: 'Abrir o microfone'
}

const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1 })
const signed = new Intl.NumberFormat('pt-BR', { signDisplay: 'exceptZero' })

const KNOBS: Record<VoiceKnobId, { label: string; format: (value: number) => string }> = {
  pitchShift: {
    label: 'Tom',
    format: (value) => `${signed.format(value)} ${Math.abs(value) === 1 ? 'semitom' : 'semitons'}`
  },
  reverbAmount: { label: 'Profundidade do eco', format: (value) => `${Math.round(value * 100)}%` },
  bubbleRate: { label: 'Velocidade do borbulho', format: (value) => `${decimal.format(value)} por segundo` }
}

type VoicePanelProps = {
  /** Ao Vivo has no knobs. */
  mode: 'prep' | 'live'
}

/**
 * VoicePanel — Modulador de Voz do Guardião. It only shows the state of
 * VoiceModulator, which owns the microphone, so the same capture goes on when
 * the screen changes between Preparo and Ao Vivo.
 */
export default function VoicePanel({ mode }: VoicePanelProps) {
  const { mic, preset, params } = useSyncExternalStore(VoiceModulator.subscribe, VoiceModulator.getState)
  const isOpen = mic === 'on' || mic === 'starting'

  return (
    <section className="voice-panel" aria-label="Voz do Guardião">
      <button
        type="button"
        className="voice-mic"
        aria-pressed={isOpen}
        onClick={() => (isOpen ? VoiceModulator.stop() : void VoiceModulator.start())}
      >
        <span className={`voice-light ${mic === 'on' ? 'is-on' : ''}`} aria-hidden="true" />
        {MIC_LABELS[mic]}
      </button>
      {mic === 'failed' && (
        <p className="message is-error" role="alert">
          O microfone não abriu ou foi desligado. Confira se ele está conectado e liberado nas configurações do sistema.
        </p>
      )}
      <div className="voice-presets" role="group" aria-label="Entidade">
        {VOICE_PRESETS.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={preset.id === id} onClick={() => VoiceModulator.applyPreset(id)}>
            {name}
          </button>
        ))}
      </div>
      {mode === 'prep' && (
        <div className="voice-knobs" role="group" aria-label={`Ajustes de ${preset.name}`}>
          {knobsOf(preset).map(({ id, min, max, step }) => {
            const { label, format } = KNOBS[id]
            const value = params[id] ?? min
            return (
              <label key={id} className="voice-knob">
                <span>{label}</span>
                <output aria-hidden="true">{format(value)}</output>
                <input
                  type="range"
                  aria-label={label}
                  aria-valuetext={format(value)}
                  min={min}
                  max={max}
                  step={step}
                  value={value}
                  onChange={(e) => VoiceModulator.setKnob(id, Number(e.target.value))}
                />
              </label>
            )
          })}
        </div>
      )}
    </section>
  )
}
