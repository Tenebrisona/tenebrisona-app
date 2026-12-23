import { PiMicrophoneFill, PiMicrophoneSlashFill } from 'react-icons/pi'
import { VoiceModulator } from '../../audio/VoiceModulator'
import { useVoiceLibrary } from '../../audio/useVoiceLibrary'
import { knobsOf, knobValue, VOICE_PRESETS } from '../../audio/voice-presets'
import type { VoiceKnobId } from '../../shared/types/audio.types'
import { VOICE_CONTROLS } from '../../shared/voice-controls'
import { MIC_FAILED, toggleMicrophone, useVoice } from './voice'
import DuckingToggle from './DuckingToggle'
import MicMeter from './MicMeter'
import VoiceVolume from './VoiceVolume'
import './voice.css'

/** The open microphone says its state, not the action: it is the one that must be seen. */
const MIC_LABELS = {
  off: 'Abrir o microfone',
  starting: 'Abrindo…',
  on: 'Microfone aberto',
  failed: 'Abrir o microfone'
}

const decimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1 })

/** The native voices have their own scale for these; the others use the one of the studio. */
const NATIVE_KNOBS: Record<VoiceKnobId, { label: string; format: (value: number) => string }> = {
  pitchShift: VOICE_CONTROLS.pitch_semitones,
  reverbAmount: { label: 'Profundidade do eco', format: (value) => `${Math.round(value * 100)}%` },
  bubbleRate: { label: 'Velocidade do borbulho', format: (value) => `${decimal.format(value)} por segundo` }
}
const KNOBS = { ...NATIVE_KNOBS, ...VOICE_CONTROLS }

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
  const { mic, preset, current } = useVoice()
  const own = useVoiceLibrary()
  const hasOwn = own.length > 0
  const isOpen = mic === 'on' || mic === 'starting'

  return (
    <section className={`voice-panel is-${mode} ${hasOwn ? 'has-own' : ''}`} aria-label="Voz do Guardião">
      <div className="voice-zone">
        <button
          type="button"
          className={`voice-mic ${mic === 'on' ? 'is-on' : ''}`}
          aria-pressed={isOpen}
          onClick={toggleMicrophone}
        >
          {mic === 'on' ? <PiMicrophoneFill aria-hidden="true" /> : <PiMicrophoneSlashFill aria-hidden="true" />}
          <span>
            {MIC_LABELS[mic]}
            {mic === 'on' && <span className="voice-mic-help"> aperte para fechar</span>}
          </span>
        </button>
        {mode === 'prep' && <MicMeter isOpen={mic === 'on'} />}
        {mode === 'prep' && <VoiceVolume />}
        <DuckingToggle mode={mode} />
        {mode === 'prep' && (
          <p className="hint">
            A voz sai transformada pelas caixas de som. Se apitar, use fones, afaste o microfone das caixas ou baixe o
            volume da voz. O microfone continua aberto ao mudar para o Ao Vivo e fecha quando você sai da investigação.
          </p>
        )}
        {mode === 'prep' && mic === 'failed' && <p className="message is-error" role="alert">{MIC_FAILED}</p>}
      </div>
      <div className="voice-zone">
        <div className="voice-presets" role="group" aria-label="Entidade">
          {VOICE_PRESETS.map(({ id, name }) => (
            <button key={id} type="button" aria-pressed={preset.id === id} onClick={() => VoiceModulator.applyPreset(id)}>
              {name}
            </button>
          ))}
          {mode === 'prep' && own.map(({ id, name }) => (
            <button key={id} type="button" aria-pressed={preset.id === id} onClick={() => VoiceModulator.applyPreset(id)}>
              {name}
            </button>
          ))}
        </div>
        {mode === 'live' && (
          <select
            className="voice-select"
            aria-label="Entidade"
            data-hotkeys=""
            value={preset.id}
            onChange={(e) => VoiceModulator.applyPreset(e.target.value)}
          >
            {VOICE_PRESETS.map(({ id, name }) => <option key={id} value={id}>Voz: {name}</option>)}
            {hasOwn && (
              <optgroup label="Suas vozes">
                {own.map(({ id, name }) => <option key={id} value={id}>Voz: {name}</option>)}
              </optgroup>
            )}
          </select>
        )}
        {mode === 'prep' && (
          <div className="voice-knobs" role="group" aria-label={`Ajustes de ${preset.name}`}>
            {knobsOf(preset).map(({ id, min, max, step }) => {
              const { label, format } = KNOBS[id]
              const value = knobValue(current, id) ?? min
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
      </div>
    </section>
  )
}
