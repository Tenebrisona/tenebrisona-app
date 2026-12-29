import { useEffect, useState } from 'react'
import { PiHeadphonesFill, PiPowerBold } from 'react-icons/pi'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { WHISPER_ROUTINGS } from '../../shared/types/whisper.types'
import type { WhisperRouting } from '../../shared/types/whisper.types'
import { useWhisperStore } from '../../state/whisper.store'

/** What the phones of the table start with. The room itself opens in the investigation, which has the seats. */
export default function WhisperSettings() {
  useLocale()
  const { state, seats } = useWhisperStore((s) => s.status)
  /** Null until it is read. */
  const [routing, setRouting] = useState<WhisperRouting | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    window.api.getSettings().then(
      ({ whisperDefaultRouting }) => setRouting(whisperDefaultRouting),
      (cause: unknown) => console.error('[Settings]', cause)
    )
  }, [])

  const change = (next: WhisperRouting) => {
    const previous = routing
    setFailed(false)
    setRouting(next)
    window.api.updateSettings({ whisperDefaultRouting: next }).catch((cause: unknown) => {
      console.error('[Settings]', cause)
      setRouting(previous)
      setFailed(true)
    })
  }

  const isOn = state === 'on'
  const Icon = isOn ? PiHeadphonesFill : PiPowerBold
  return (
    <section aria-labelledby="settings-whispers" className="settings-whispers">
      <h3 id="settings-whispers">{t('whispers.title')}</h3>
      <p className={`settings-indicator ${isOn ? 'is-connected' : ''}`} role="status">
        <Icon aria-hidden="true" />
        <span>{isOn ? tn('whispers.phones', seats.reduce((total, { connectedCount }) => total + connectedCount, 0)) : t('settings.whispersOff')}</span>
      </p>
      <p className="hint">{t('settings.whispersWhere')}</p>
      <label className="field">
        <span>{t('whispers.routing')}</span>
        <select
          value={routing ?? ''}
          disabled={routing === null}
          aria-describedby="settings-whispers-hint"
          onChange={(e) => change(e.target.value as WhisperRouting)}
        >
          {WHISPER_ROUTINGS.map((mode) => <option key={mode} value={mode}>{t(`whispers.routing_${mode}`)}</option>)}
        </select>
      </label>
      <p id="settings-whispers-hint" className="hint">{t('settings.whispersRoutingHint')}</p>
      {failed && <p className="message is-error" role="alert">{t('settings.choiceNotSaved')}</p>}
    </section>
  )
}
