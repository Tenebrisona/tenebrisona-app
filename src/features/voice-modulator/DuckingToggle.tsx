import { PiWaveformFill, PiWaveformSlashFill } from 'react-icons/pi'
import { useVoiceDuckingStore } from '../../audio/voice-ducking.store'
import { setDucking, useDuckingSaveStore } from './voice'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

/** In Ao Vivo it is only an icon beside the microphone, so nothing there loses its place. */
export default function DuckingToggle({ mode }: { mode: 'prep' | 'live' }) {
  useLocale()
  const enabled = useVoiceDuckingStore((s) => s.enabled)
  const hasFailed = useDuckingSaveStore((s) => s.hasFailed)
  const isLive = mode === 'live'
  const label = t('voice.ducking')

  return (
    <>
      <button
        type="button"
        className={`voice-ducking ${isLive ? 'is-icon' : ''}`}
        aria-pressed={enabled}
        aria-label={isLive ? label : undefined}
        title={isLive ? t(enabled ? 'voice.duckingOn' : 'voice.duckingOff', { label }) : undefined}
        onClick={() => setDucking(!enabled)}
      >
        {enabled ? <PiWaveformFill aria-hidden="true" /> : <PiWaveformSlashFill aria-hidden="true" />}
        {!isLive && label}
      </button>
      {hasFailed && !isLive && <p className="message is-error" role="alert">{t('voice.duckingNotSaved')}</p>}
    </>
  )
}
