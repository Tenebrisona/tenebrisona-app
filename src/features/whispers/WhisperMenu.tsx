import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PiMagnifyingGlassBold, PiStopFill, PiWarningFill } from 'react-icons/pi'
import { listenerOf, onWhisperLost, sendWhisper, stopWhisper, useWhisperStore } from '../../state/whisper.store'
import { useAudioStore } from '../../state/audio.store'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Investigator } from '../../shared/types/investigation.types'
import { LETTER_MAX_LENGTH, WHISPER_SYNTHS } from '../../shared/types/whisper.types'
import type { WhisperCue } from '../../shared/types/whisper.types'
import Modal from '../../shared/ui/modal/modal'
import SoundPickerModal from '../soundboard/SoundPickerModal'
import { useSessionLogStore } from '../investigations/session-log.store'
import './whispers.css'

type WhisperMenuProps = {
  investigator: Investigator
  onClose: () => void
}

type Sent = { state: 'sending' | 'sent' | 'silent' | 'lost'; title: string; cueId?: string }

/**
 * What can be heard only by this investigator. A cue that the phone does not
 * confirm is never played on the table: that would give the secret away.
 */
export default function WhisperMenu({ investigator, onClose }: WhisperMenuProps) {
  useLocale()
  const { id, character_name: name, investigation_id: investigationId } = investigator
  const isConnected = useWhisperStore((state) => listenerOf(state, id) !== undefined)
  const assets = useAudioStore((s) => s.assets)
  const sounds = assets.filter((asset) => !asset.missing_flag && (asset.type === 'sfx' || asset.type === 'voice'))
  const favorites = sounds.filter((asset) => asset.favorite === 1)
  const [isPicking, setIsPicking] = useState(false)
  const [sent, setSent] = useState<Sent | null>(null)
  const isSending = useRef(false)
  const hasRoom = useWhisperStore(({ status }) => status.seats.some((seat) => seat.investigatorId === id))
  const [letter, setLetter] = useState('')
  const [letterState, setLetterState] = useState<'letterHint' | 'letterSent' | 'letterWaits' | 'actionFailed'>('letterHint')

  useEffect(() => onWhisperLost(({ cueId }) =>
    setSent((now) => (now?.cueId === cueId ? { ...now, state: 'lost' } : now))), [])

  const send = async (cue: WhisperCue, title: string) => {
    // A double click would play it twice
    if (isSending.current || !isConnected) return
    isSending.current = true
    setSent({ state: 'sending', title })
    const { cueId, wasStopped } = await sendWhisper(id, cue)
    isSending.current = false
    if (wasStopped) return setSent(null)
    if (cueId === null) return setSent({ state: 'silent', title })
    useSessionLogStore.getState().addEntry(investigationId, 'whisper_sent', { investigatorId: id, name, title })
    setSent({ state: 'sent', title, cueId })
  }

  const write = async (e: FormEvent) => {
    e.preventDefault()
    const text = letter.trim()
    if (!text) return
    try {
      const isShown = await window.api.sendWhisperLetter(id, text)
      useSessionLogStore.getState().addEntry(investigationId, 'letter_sent', { investigatorId: id, name, text })
      setLetter('')
      setLetterState(isShown ? 'letterSent' : 'letterWaits')
    } catch (cause) {
      console.error('[Whisper]', cause)
      setLetterState('actionFailed')
    }
  }

  const cueButton = (key: string | number, cue: WhisperCue, title: string) => (
    <button key={key} type="button" title={title} disabled={!isConnected} onClick={() => void send(cue, title)}>
      <span>{title}</span>
    </button>
  )

  const isProblem = !isConnected || sent?.state === 'silent' || sent?.state === 'lost'
  const status = sent?.state === 'silent' ? t('whispers.noAnswer')
    : sent?.state === 'lost' ? t('whispers.lost')
    : !isConnected ? t('whispers.left')
    : sent ? t(sent.state === 'sending' ? 'whispers.sending' : 'whispers.sent', { title: sent.title })
    : ''

  return (
    <>
      <Modal title={t('whispers.whisperTo', { name })} className="whisper-menu" onClose={onClose}>
        {hasRoom && (
          <form className="whisper-letter" onSubmit={(e) => void write(e)}>
            <h4 id="whisper-letter">{t('whispers.letter', { name })}</h4>
            <input
              type="text"
              maxLength={LETTER_MAX_LENGTH}
              aria-labelledby="whisper-letter"
              aria-describedby="whisper-letter-note"
              value={letter}
              onChange={(e) => setLetter(e.target.value)}
            />
            <button type="submit" disabled={letter.trim() === ''}>{t('whispers.letterSend')}</button>
            <p id="whisper-letter-note" className="hint" role="status">{t(`whispers.${letterState}`)}</p>
          </form>
        )}
        <h4 id="whisper-synths">{t('whispers.synths')}</h4>
        <div className="whisper-synths" role="group" aria-labelledby="whisper-synths">
          {WHISPER_SYNTHS.map((synth) => cueButton(synth, { kind: 'synth', synth }, t(`whispers.synth_${synth}`)))}
        </div>
        <h4 id="whisper-favorites">{t('whispers.favorites')}</h4>
        {favorites.length === 0 ? (
          <p className="hint">{t('whispers.noFavorites')}</p>
        ) : (
          <div className="whisper-favorites" role="group" aria-labelledby="whisper-favorites">
            {favorites.map((asset) => cueButton(asset.id, { kind: 'asset', assetId: asset.id }, asset.title))}
          </div>
        )}
        <button type="button" className="whisper-other" aria-haspopup="dialog" disabled={!isConnected || sounds.length === 0} onClick={() => setIsPicking(true)}>
          <PiMagnifyingGlassBold aria-hidden="true" />{t('whispers.chooseOther')}
        </button>
        <p className={`whisper-status ${isProblem ? 'is-problem' : ''}`} role="status">
          {isProblem && <PiWarningFill aria-hidden="true" />}
          <span>{status}</span>
        </p>
        <div className="actions">
          <button type="button" disabled={!isConnected} onClick={() => stopWhisper(id)}>
            <PiStopFill aria-hidden="true" />{t('whispers.stop')}
          </button>
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.close')}</button>
        </div>
      </Modal>
      {isPicking && (
        <SoundPickerModal
          title={t('whispers.chooseFor', { name })}
          sounds={sounds}
          chosen={new Set()}
          isSecret
          onPick={({ id: assetId, title }) => void send({ kind: 'asset', assetId }, title)}
          onClose={() => setIsPicking(false)}
        />
      )}
    </>
  )
}
