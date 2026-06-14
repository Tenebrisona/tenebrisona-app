import { useState } from 'react'
import { PiWaveformFill, PiWaveformSlashFill } from 'react-icons/pi'
import { saveVoiceDucking, useVoiceDuckingStore } from '../../audio/voice-ducking.store'

const LABEL = 'Baixar a música quando falo'

/** In Ao Vivo it is only an icon beside the microphone, so nothing there loses its place. */
export default function DuckingToggle({ mode }: { mode: 'prep' | 'live' }) {
  const enabled = useVoiceDuckingStore((s) => s.enabled)
  const [failed, setFailed] = useState(false)
  const isLive = mode === 'live'

  const toggle = () => {
    saveVoiceDucking({ enabled: !enabled }).then(
      () => setFailed(false),
      (cause: unknown) => {
        console.error('[DuckingToggle]', cause)
        setFailed(true)
      }
    )
  }

  return (
    <>
      <button
        type="button"
        className={`voice-ducking ${isLive ? 'is-icon' : ''}`}
        aria-pressed={enabled}
        aria-label={isLive ? LABEL : undefined}
        title={isLive ? `${LABEL}: ${enabled ? 'ligado' : 'desligado'}` : undefined}
        onClick={toggle}
      >
        {enabled ? <PiWaveformFill aria-hidden="true" /> : <PiWaveformSlashFill aria-hidden="true" />}
        {!isLive && LABEL}
      </button>
      {failed && !isLive && (
        <p className="message is-error" role="alert">A escolha está valendo, mas não foi salva. Ao reabrir o app, volta a anterior.</p>
      )}
    </>
  )
}
