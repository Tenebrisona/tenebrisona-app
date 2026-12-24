import { PiMicrophoneFill, PiMicrophoneSlashFill } from 'react-icons/pi'
import { VoiceModulator } from '../../audio/VoiceModulator'
import { useVoiceLibrary } from '../../audio/useVoiceLibrary'
import { knobsOf, knobValue, VOICE_PRESETS } from '../../audio/voice-presets'
import type { VoiceKnobId } from '../../shared/types/audio.types'
import { VOICE_CONTROLS } from '../../shared/voice-controls'
import { toggleMicrophone, useVoice } from './voice'
import DuckingToggle from './DuckingToggle'
import MicMeter from './MicMeter'
import VoiceVolume from './VoiceVolume'
import { formatNumber, t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './voice.css'

/** The open microphone says its state, not the action: it is the one that must be seen. */
const MIC_LABELS = {
  off: 'voice.micOff',
  starting: 'voice.micStarting',
  on: 'voice.micOn',
  failed: 'voice.micOff'
} as const

/** The native voices have their own scale for these; the others use the one of the studio. */
const nativeKnobs = (): Record<VoiceKnobId, { label: string; format: (value: number) => string }> => ({
  pitchShift: VOICE_CONTROLS.pitch_semitones,
  reverbAmount: { label: t('voice.echoDepth'), format: (value) => `${Math.round(value * 100)}%` },
  bubbleRate: {
    label: t('voice.bubbleSpeed'),
    format: (value) => t('voice.perSecond', { value: formatNumber(value, { minimumFractionDigits: 1 }) })
  }
})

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
  useLocale()
  const { mic, preset, current } = useVoice()
  const own = useVoiceLibrary()
  const hasOwn = own.length > 0
  const isOpen = mic === 'on' || mic === 'starting'
  const knobs = { ...nativeKnobs(), ...VOICE_CONTROLS }

  return (
    <section className={`voice-panel is-${mode} ${hasOwn ? 'has-own' : ''}`} aria-label={t('voice.panel')}>
      <div className="voice-zone">
        <button
          type="button"
          className={`voice-mic ${mic === 'on' ? 'is-on' : ''}`}
          aria-pressed={isOpen}
          onClick={toggleMicrophone}
        >
          {mic === 'on' ? <PiMicrophoneFill aria-hidden="true" /> : <PiMicrophoneSlashFill aria-hidden="true" />}
          <span>
            {t(MIC_LABELS[mic])}
            {mic === 'on' && <span className="voice-mic-help">{t('voice.pressToClose')}</span>}
          </span>
        </button>
        {mode === 'prep' && <MicMeter isOpen={mic === 'on'} />}
        {mode === 'prep' && <VoiceVolume />}
        <DuckingToggle mode={mode} />
        {mode === 'prep' && (
          <p className="hint">{t('voice.hint')}</p>
        )}
        {mode === 'prep' && mic === 'failed' && <p className="message is-error" role="alert">{t('voice.micFailed')}</p>}
      </div>
      <div className="voice-zone">
        <div className="voice-presets" role="group" aria-label={t('voice.entity')}>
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
            aria-label={t('voice.entity')}
            data-hotkeys=""
            value={preset.id}
            onChange={(e) => VoiceModulator.applyPreset(e.target.value)}
          >
            {VOICE_PRESETS.map(({ id, name }) => <option key={id} value={id}>{t('voice.voiceOption', { name })}</option>)}
            {hasOwn && (
              <optgroup label={t('voice.yourVoices')}>
                {own.map(({ id, name }) => <option key={id} value={id}>{t('voice.voiceOption', { name })}</option>)}
              </optgroup>
            )}
          </select>
        )}
        {mode === 'prep' && (
          <div className="voice-knobs" role="group" aria-label={t('voice.adjust', { name: preset.name })}>
            {knobsOf(preset).map(({ id, min, max, step }) => {
              const { label, format } = knobs[id]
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
