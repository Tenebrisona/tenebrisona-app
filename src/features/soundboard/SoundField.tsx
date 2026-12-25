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
  /** The id of the text that says what is wrong with it. */
  problemId?: string
  onChange: (asset: Asset) => void
}

/** SoundField — a field whose value is one sound of the Liber. */
export default function SoundField({ id, label, sounds, value, problemId, onChange }: SoundFieldProps) {
  useLocale()
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <button
        id={id}
        type="button"
        className={`sound-field ${problemId ? 'is-invalid' : ''}`}
        aria-haspopup="dialog"
        aria-label={t('picker.fieldLabel', { label, value: value?.title ?? t('sounds.chooseTheSound') })}
        aria-describedby={problemId}
        title={value?.title}
        onClick={() => setIsOpen(true)}
      >
        {value && <SoundIcon type={value.type} />}
        <span className="sound-field-title">{value?.title ?? t('sounds.chooseTheSound')}</span>
        {value?.duration_ms != null && <span className="sound-field-time numeric">{formatDuration(value.duration_ms)}</span>}
        <PiCaretDownBold aria-hidden="true" />
      </button>
      {isOpen && (
        <SoundPickerModal title={label} sounds={sounds} chosen={new Set(value ? [value.id] : [])} onPick={onChange} onClose={() => setIsOpen(false)} />
      )}
    </>
  )
}
