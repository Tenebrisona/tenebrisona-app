import { PiWaveformFill, PiWaveformSlashFill } from 'react-icons/pi'
import { useVoiceDuckingStore } from '../../audio/voice-ducking.store'
import { DUCKING_NOT_SAVED, setDucking, useDuckingSaveStore } from './voice'

const LABEL = 'Baixar a música quando falo'

/** In Ao Vivo it is only an icon beside the microphone, so nothing there loses its place. */
export default function DuckingToggle({ mode }: { mode: 'prep' | 'live' }) {
  const enabled = useVoiceDuckingStore((s) => s.enabled)
  const hasFailed = useDuckingSaveStore((s) => s.hasFailed)
  const isLive = mode === 'live'

  return (
    <>
      <button
        type="button"
        className={`voice-ducking ${isLive ? 'is-icon' : ''}`}
        aria-pressed={enabled}
        aria-label={isLive ? LABEL : undefined}
        title={isLive ? `${LABEL}: ${enabled ? 'ligado' : 'desligado'}` : undefined}
        onClick={() => setDucking(!enabled)}
      >
        {enabled ? <PiWaveformFill aria-hidden="true" /> : <PiWaveformSlashFill aria-hidden="true" />}
        {!isLive && LABEL}
      </button>
      {hasFailed && !isLive && <p className="message is-error" role="alert">{DUCKING_NOT_SAVED}</p>}
    </>
  )
}
