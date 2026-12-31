import { useState } from 'react'
import { PiArrowsClockwiseBold, PiCopyBold, PiSpeakerHighFill } from 'react-icons/pi'
import { sendWhisper, useWhisperStore } from '../../state/whisper.store'
import { t } from '../../shared/i18n'
import type { MessageKey } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { qrPath, qrViewSize } from '../../shared/qr/qr'
import type { Investigator } from '../../shared/types/investigation.types'
import { WHISPER_ROUTINGS } from '../../shared/types/whisper.types'
import type { WhisperSeatState } from '../../shared/types/whisper.types'
import Modal from '../../shared/ui/modal/modal'

type SeatModalProps = {
  investigator: Investigator
  seat: WhisperSeatState
  onClose: () => void
}

type Note = Extract<MessageKey, 'whispers.copied' | 'whispers.renewed' | 'whispers.testSent' | 'whispers.noAnswer' | 'whispers.actionFailed'>

/** How a player gets in: the QR code and the link, and where their hallucinations play. */
export default function SeatModal({ investigator: { id, character_name: name }, seat, onClose }: SeatModalProps) {
  useLocale()
  const { setRouting, renewSeat } = useWhisperStore()
  const [note, setNote] = useState<Note | null>(null)
  const size = qrViewSize(seat.qrSvgMatrix)

  const attempt = (doing: Promise<unknown>, done?: Note) => {
    setNote(null)
    doing.then(
      () => done && setNote(done),
      (cause: unknown) => {
        console.error('[Whisper]', cause)
        setNote('whispers.actionFailed')
      }
    )
  }

  const test = async () => {
    setNote(null)
    setNote((await sendWhisper(id, { kind: 'test' })).cueId !== null ? 'whispers.testSent' : 'whispers.noAnswer')
  }

  return (
    <Modal title={t('whispers.phoneOf', { name })} className="seat-modal" onClose={onClose}>
      <div className="seat-modal-columns">
        <figure className="bookplate">
          <i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" />
          <p>{t('whispers.bookplate')} <strong>{name}</strong></p>
          <svg
            className="seat-qr"
            viewBox={`0 0 ${size} ${size}`}
            shapeRendering="crispEdges"
            role="img"
            aria-label={t('whispers.qrLabel', { name })}
          >
            <path d={qrPath(seat.qrSvgMatrix)} />
          </svg>
          <figcaption>{t(seat.connectedCount > 0 ? 'whispers.plateOpen' : 'whispers.scan')}</figcaption>
        </figure>
        <div>
          <p className="seat-link">{seat.joinUrl}</p>
          <div className="seat-buttons">
            <button type="button" className="is-primary" onClick={() => attempt(window.api.copyWhisperLink(id), 'whispers.copied')}>
              <PiCopyBold aria-hidden="true" />{t('whispers.copy')}
            </button>
            <button type="button" aria-describedby="seat-renew-hint" onClick={() => attempt(renewSeat(id), 'whispers.renewed')}>
              <PiArrowsClockwiseBold aria-hidden="true" />{t('whispers.renew')}
            </button>
          </div>
          <p id="seat-renew-hint" className="hint">{t('whispers.renewHint')}</p>
          <p id="seat-routing">{t('whispers.routing')}</p>
          <div className="segments" role="group" aria-labelledby="seat-routing">
            {WHISPER_ROUTINGS.map((mode) => (
              <button
                key={mode}
                type="button"
                data-ui-sound="small"
                aria-pressed={seat.routingMode === mode}
                onClick={() => attempt(setRouting(id, mode))}
              >
                {t(`whispers.routing_${mode}`)}
              </button>
            ))}
          </div>
          <p className="hint">{t('whispers.routingHint')}</p>
          <button type="button" disabled={seat.connectedCount === 0} onClick={() => void test()}>
            <PiSpeakerHighFill aria-hidden="true" />{t('whispers.test')}
          </button>
        </div>
      </div>
      <p className="seat-note" role="status">{note && t(note)}</p>
      <div className="actions">
        <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.close')}</button>
      </div>
    </Modal>
  )
}
