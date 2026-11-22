import { useState } from 'react'
import { PiCheckCircleFill, PiEarFill, PiMinusCircleBold, PiQrCodeBold, PiWarningFill } from 'react-icons/pi'
import { listenerOf, useWhisperStore } from '../../state/whisper.store'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Investigator } from '../../shared/types/investigation.types'
import SeatModal from './SeatModal'
import WhisperMenu from './WhisperMenu'
import './whispers.css'

/** Where one investigator hears the whispers, on their sheet. Nothing while the room is closed and they are not at the virtual tabletop. */
export default function SeatRow({ investigator }: { investigator: Investigator }) {
  useLocale()
  const [modal, setModal] = useState<'seat' | 'whisper' | null>(null)
  const seat = useWhisperStore(({ status }) =>
    status.state === 'on' ? status.seats.find((item) => item.investigatorId === investigator.id) : undefined)
  const listener = useWhisperStore((state) => listenerOf(state, investigator.id))
  if (!seat && !listener) return null
  const isConnected = listener !== undefined
  const hasPhone = seat !== undefined && seat.connectedCount > 0
  const isWeak = hasPhone && seat.isWeak
  const { character_name: name } = investigator

  return (
    <div className="seat-row">
      <p className={!isConnected ? '' : isWeak ? 'is-weak' : 'is-connected'}>
        {!isConnected ? <PiMinusCircleBold aria-hidden="true" /> : isWeak ? <PiWarningFill aria-hidden="true" /> : <PiCheckCircleFill aria-hidden="true" />}
        <span>
          {t(!isConnected ? 'whispers.disconnected' : isWeak ? 'whispers.weak' : hasPhone ? 'whispers.connected' : 'whispers.online')}
          {listener && <small>{t(`whispers.routing_${listener.routingMode}`)}</small>}
        </span>
      </p>
      {seat && (
        <button type="button" data-ui-sound="small" aria-label={t('whispers.phoneOf', { name })} onClick={() => setModal('seat')}>
          <PiQrCodeBold aria-hidden="true" />{t('whispers.phone')}
        </button>
      )}
      <button type="button" disabled={!isConnected} aria-label={t('whispers.whisperTo', { name })} onClick={() => setModal('whisper')}>
        <PiEarFill aria-hidden="true" />{t('whispers.whisper')}
      </button>
      {modal === 'seat' && seat && <SeatModal investigator={investigator} seat={seat} onClose={() => setModal(null)} />}
      {modal === 'whisper' && <WhisperMenu investigator={investigator} onClose={() => setModal(null)} />}
    </div>
  )
}
