import { useSyncExternalStore } from 'react'
import { VoiceModulator, VOICE_PRESETS } from '../../audio/VoiceModulator'
import './voice.css'

const MIC_LABELS = {
  off: 'Abrir o microfone',
  starting: 'Abrindo…',
  on: 'Fechar o microfone',
  failed: 'Abrir o microfone'
}

/**
 * VoicePanel — Modulador de Voz do Guardião. It only shows the state of
 * VoiceModulator, which owns the microphone, so the same capture goes on when
 * the screen changes between Preparo and Ao Vivo.
 */
export default function VoicePanel() {
  const { mic, preset } = useSyncExternalStore(VoiceModulator.subscribe, VoiceModulator.getState)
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
        <p className="session-error" role="alert">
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
    </section>
  )
}
