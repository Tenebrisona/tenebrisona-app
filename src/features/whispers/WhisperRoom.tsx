import { useState } from 'react'
import { PiHeadphonesFill, PiWarningFill } from 'react-icons/pi'
import { useWhisperStore } from '../../state/whisper.store'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './whispers.css'

/** The room of private whispers of this investigation. */
export default function WhisperRoom({ investigationId }: { investigationId: number }) {
  useLocale()
  const { status, canPlayersEdit, open, close, chooseAddress, setPlayersEdit } = useWhisperStore()
  const [hasFailed, setHasFailed] = useState(false)
  const isOn = status.state === 'on' && status.investigationId === investigationId
  const count = status.seats.reduce((total, seat) => total + seat.connectedCount, 0)

  const attempt = (doing: Promise<void>) => {
    doing.then(
      () => setHasFailed(false),
      (cause: unknown) => {
        console.error('[Whisper]', cause)
        setHasFailed(true)
      }
    )
  }

  const failure = status.state === 'failed'
    ? t(status.failure === 'port_in_use' ? 'whispers.failedPort' : status.failure === 'no_network' ? 'whispers.failedNetwork' : 'whispers.failed')
    : hasFailed ? t('whispers.actionFailed') : null

  const error = failure && <p className="message is-error" role="alert"><PiWarningFill aria-hidden="true" /> {failure}</p>

  // Closed, it is one button of the bar, so that the sheets keep their place
  if (!isOn) {
    return (
      <>
        <button type="button" title={t('whispers.hint')} onClick={() => attempt(open(investigationId))}>
          <PiHeadphonesFill aria-hidden="true" />{t('whispers.open')}
        </button>
        {error}
      </>
    )
  }

  return (
    <section className="whisper-room" aria-labelledby="whisper-room-title">
      <div className="whisper-room-row">
        <h3 id="whisper-room-title"><PiHeadphonesFill aria-hidden="true" />{t('whispers.title')}</h3>
        <p className="numeric" role="status">{tn('whispers.phones', count)}</p>
        {status.addresses.length > 1 && (
          <label>
            <span className="whisper-address-label">{t('whispers.address')} </span>
            <select aria-label={t('whispers.address')} value={status.address ?? ''} onChange={(e) => attempt(chooseAddress(e.target.value))}>
              {status.addresses.map(({ address, name }) => <option key={address} value={address}>{address} ({name})</option>)}
            </select>
          </label>
        )}
        <button type="button" onClick={() => attempt(close())}>{t('whispers.close')}</button>
      </div>
      <label className="whisper-players-edit">
        <input type="checkbox" checked={canPlayersEdit} onChange={(e) => attempt(setPlayersEdit(e.target.checked))} />
        {t('whispers.playersEdit')}
      </label>
      <p className="whisper-room-hint hint">{t('whispers.hint')}</p>
      {error}
    </section>
  )
}
