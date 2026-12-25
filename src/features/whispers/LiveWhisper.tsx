import { useState } from 'react'
import { PiEarFill } from 'react-icons/pi'
import { useVttStore } from '../../state/vtt.store'
import { listenerOf, useWhisperStore } from '../../state/whisper.store'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Investigator } from '../../shared/types/investigation.types'
import WhisperMenu from './WhisperMenu'
import './whispers.css'

/**
 * The one button of Ao Vivo, for the chosen investigator. Its place exists for as
 * long as the room does, or the bridge with the virtual tabletop, which only the
 * Keeper opens or closes: a player that joins or leaves moves nothing.
 */
export default function LiveWhisper({ investigator }: { investigator: Investigator }) {
  useLocale()
  const hasRoom = useWhisperStore(({ status }) => status.state !== 'off')
  const hasBridge = useVttStore(({ status }) => status.state === 'waiting' || status.state === 'connected')
  const isConnected = useWhisperStore((state) => listenerOf(state, investigator.id) !== undefined)
  const [isOpen, setIsOpen] = useState(false)
  if (!hasRoom && !hasBridge) return null
  const label = t('whispers.whisperTo', { name: investigator.character_name })

  return (
    <div className="live-whisper">
      {isConnected && (
        <button type="button" className="is-icon" aria-label={label} title={label} onClick={() => setIsOpen(true)}>
          <PiEarFill aria-hidden="true" />
        </button>
      )}
      {/* It stays open if the phone leaves, and says so */}
      {isOpen && <WhisperMenu investigator={investigator} onClose={() => setIsOpen(false)} />}
    </div>
  )
}
