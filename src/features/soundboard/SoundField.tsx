import { useState } from 'react'
import { PiCaretDownBold } from 'react-icons/pi'
import type { Asset } from '../../shared/types/investigation.types'
import { formatDuration } from '../../shared/format-time'
import SoundIcon from './SoundIcon'
import SoundPickerModal from './SoundPickerModal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type SoundFieldProps = {
  id?: string
  /** What the sound is for: the accessible name, and the title of the window. */
  label: string
  sounds: readonly Asset[]
  value: Asset | null
  /** What it says while there is none. */
  placeholder?: string
  isDisabled?: boolean
  /** The id of a text that explains the field. */
  hintId?: string
  /** The id of the text that says what is wrong with it. */
  problemId?: string
  /** Before the window opens, for what is being heard outside of it. */
  onOpen?: () => void
  onChange: (asset: Asset) => void
}

/** SoundField — a field whose value is one sound of the Liber. */
export default function SoundField({ id, label, sounds, value, placeholder, isDisabled = false, hintId, problemId, onOpen, onChange }: SoundFieldProps) {
  useLocale()
  const text = value?.title ?? placeholder ?? t('sounds.chooseTheSound')
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <button
        id={id}
        type="button"
        className={`sound-field ${problemId ? 'is-invalid' : ''}`}
        aria-haspopup="dialog"
        aria-label={t('picker.fieldLabel', { label, value: text })}
        aria-describedby={problemId ?? hintId}
        disabled={isDisabled}
        title={value?.title}
        onClick={() => {
          onOpen?.()
          setIsOpen(true)
        }}
      >
        {value && <SoundIcon type={value.type} />}
        <span className="sound-field-title">{text}</span>
        {value?.duration_ms != null && <span className="sound-field-time numeric">{formatDuration(value.duration_ms)}</span>}
        <PiCaretDownBold aria-hidden="true" />
      </button>
      {isOpen && (
        <SoundPickerModal title={label} sounds={sounds} chosen={new Set(value ? [value.id] : [])} onPick={onChange} onClose={() => setIsOpen(false)} />
      )}
    </>
  )
}
