import { useState } from 'react'
import { PiCheckCircleFill, PiEarFill, PiMinusCircleBold, PiQrCodeBold, PiWarningFill } from 'react-icons/pi'
import { useWhisperStore } from '../../state/whisper.store'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Investigator } from '../../shared/types/investigation.types'
import SeatModal from './SeatModal'
import WhisperMenu from './WhisperMenu'
import './whispers.css'

/** The phone of one investigator, on their sheet. Nothing while the room is closed. */
export default function SeatRow({ investigator }: { investigator: Investigator }) {
  useLocale()
  const [modal, setModal] = useState<'seat' | 'whisper' | null>(null)
  const seat = useWhisperStore(({ status }) =>
    status.state === 'on' ? status.seats.find((item) => item.investigatorId === investigator.id) : undefined)
  if (!seat) return null
  const isConnected = seat.connectedCount > 0
  const { character_name: name } = investigator

  return (
    <div className="seat-row">
      <p className={!isConnected ? '' : seat.isWeak ? 'is-weak' : 'is-connected'}>
        {!isConnected ? <PiMinusCircleBold aria-hidden="true" /> : seat.isWeak ? <PiWarningFill aria-hidden="true" /> : <PiCheckCircleFill aria-hidden="true" />}
        <span>
          {t(!isConnected ? 'whispers.disconnected' : seat.isWeak ? 'whispers.weak' : 'whispers.connected')}
          {isConnected && <small>{t(`whispers.routing_${seat.routingMode}`)}</small>}
        </span>
      </p>
      <button type="button" data-ui-sound="small" aria-label={t('whispers.phoneOf', { name })} onClick={() => setModal('seat')}>
        <PiQrCodeBold aria-hidden="true" />{t('whispers.phone')}
      </button>
      <button type="button" disabled={!isConnected} aria-label={t('whispers.whisperTo', { name })} onClick={() => setModal('whisper')}>
        <PiEarFill aria-hidden="true" />{t('whispers.whisper')}
      </button>
      {modal === 'seat' && <SeatModal investigator={investigator} seat={seat} onClose={() => setModal(null)} />}
      {modal === 'whisper' && <WhisperMenu investigator={investigator} onClose={() => setModal(null)} />}
    </div>
  )
}
