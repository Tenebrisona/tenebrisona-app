import { useState } from 'react'
import { PiMicrophoneFill, PiMicrophoneSlashFill } from 'react-icons/pi'
import { VoiceModulator } from '../../audio/VoiceModulator'
import { useVoiceLibrary } from '../../audio/useVoiceLibrary'
import { customVoiceId, knobsOf, knobValue, VOICE_PRESETS } from '../../audio/voice-presets'
import { useLoadoutStore } from '../../state/loadout.store'
import { liveVoices, toggleId } from '../../state/session-loadout'
import { useVoicesStore } from '../../state/voices.store'
import { saveInvestigation, useInvestigationStore } from '../investigations/investigation.store'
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
  const customs = useVoicesStore((s) => s.voices)
  const chosenIds = useLoadoutStore((s) => s.voiceIds)
  const inLive = new Set(liveVoices(customs, chosenIds).map(({ id }) => customVoiceId(id)))
  // The one in use stays in the list, or the list would name another
  const listed = mode === 'live' ? own.filter(({ id }) => inLive.has(id) || id === preset.id) : own
  const isOpen = mic === 'on' || mic === 'starting'
  const knobs = { ...nativeKnobs(), ...VOICE_CONTROLS }

  return (
    <section className={`voice-panel is-${mode}`} aria-label={t('voice.panel')}>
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
        {mode === 'prep' && <LiveVoiceToggle />}
        {mode === 'prep' && <MicMeter isOpen={mic === 'on'} />}
        {mode === 'prep' && <VoiceVolume />}
        <DuckingToggle mode={mode} />
        {mode === 'prep' && (
          <p className="hint">{t('voice.hint')}</p>
        )}
        {mode === 'prep' && mic === 'failed' && <p className="message is-error" role="alert">{t('voice.micFailed')}</p>}
      </div>
      <div className="voice-zone">
        {mode === 'prep' && (
          <div className="voice-presets" role="group" aria-label={t('voice.entity')}>
            {VOICE_PRESETS.map(({ id, name }) => (
              <button key={id} type="button" aria-pressed={preset.id === id} onClick={() => VoiceModulator.applyPreset(id)}>
                {name}
              </button>
            ))}
          </div>
        )}
        {mode === 'prep' && <CastVoices />}
        {mode === 'live' && (
          <select
            className="voice-select"
            aria-label={t('voice.entity')}
            data-hotkeys=""
            value={preset.id}
            onChange={(e) => VoiceModulator.applyPreset(e.target.value)}
          >
            {VOICE_PRESETS.map(({ id, name }) => <option key={id} value={id}>{t('voice.voiceOption', { name })}</option>)}
            {listed.length > 0 && (
              <optgroup label={t('voice.yourVoices')}>
                {listed.map(({ id, name }) => <option key={id} value={id}>{t('voice.voiceOption', { name })}</option>)}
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

/** Tables that play without a microphone get a cleaner Ao Vivo. */
function LiveVoiceToggle() {
  const investigation = useInvestigationStore((s) => s.activeInvestigation)
  const [hasFailed, setHasFailed] = useState(false)
  if (!investigation) return null

  const change = async (isShown: boolean) => {
    setHasFailed(false)
    if (!isShown) VoiceModulator.stop()
    try {
      await saveInvestigation(investigation.id, { live_voice_enabled: isShown ? 1 : 0 })
    } catch (cause) {
      console.error('[VoicePanel]', cause)
      setHasFailed(true)
    }
  }

  return (
    <>
      <label className="voice-check">
        <input type="checkbox" checked={investigation.live_voice_enabled === 1} onChange={(e) => void change(e.target.checked)} />
        {t('voice.showInLive')}
      </label>
      {hasFailed && <p className="message is-error" role="alert">{t('voice.choiceNotSaved')}</p>}
    </>
  )
}

/** The voices of the Keeper: who they are, how to play them, and which ones go to Ao Vivo. */
function CastVoices() {
  const { preset } = useVoice()
  const voices = useVoicesStore((s) => s.voices)
  const { status, voiceIds, setVoices } = useLoadoutStore()
  const [hasFailed, setHasFailed] = useState(false)
  if (voices.length === 0) return null

  const cast = (id: number) => {
    setHasFailed(false)
    setVoices(toggleId(voiceIds, id)).catch((cause: unknown) => {
      console.error('[VoicePanel]', cause)
      setHasFailed(true)
    })
  }

  return (
    <div className="voice-cast" role="group" aria-label={t('voice.yourVoices')}>
      <h3>{t('voice.yourVoices')}</h3>
      <p className="hint">{t(voiceIds.length === 0 ? 'voice.castAll' : 'voice.castSome')}</p>
      {hasFailed && <p className="message is-error" role="alert">{t('voice.choiceNotSaved')}</p>}
      <ul>
        {voices.map(({ id, name, npc_role, acting_notes }) => (
          <li key={id}>
            <button type="button" aria-pressed={preset.id === customVoiceId(id)} onClick={() => VoiceModulator.applyPreset(customVoiceId(id))}>
              {name}
            </button>
            <label className="voice-check">
              <input type="checkbox" checked={voiceIds.includes(id)} disabled={status !== 'ready'} aria-label={t('voice.castNamed', { name })} onChange={() => cast(id)} />
              {t('scenes.inLive')}
            </label>
            {(npc_role || acting_notes) && (
              <p className="voice-notes">{npc_role && <strong>{npc_role}</strong>}{npc_role && acting_notes && '. '}{acting_notes}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
