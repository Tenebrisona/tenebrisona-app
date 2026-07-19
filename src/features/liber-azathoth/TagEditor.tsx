import { useId, useRef } from 'react'
import { PiPlusBold, PiXBold } from 'react-icons/pi'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { hasTag } from '../../shared/tags'

type TagEditorProps = {
  tags: string[]
  /** Every tag in use, offered as suggestions. */
  known: string[]
  text: string
  error: string | null
  onText: (text: string) => void
  onAdd: (text: string) => void
  onRemove: (tag: string) => void
}

export default function TagEditor({ tags, known, text, error, onText, onAdd, onRemove }: TagEditorProps) {
  useLocale()
  const inputRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const suggestions = known.filter((tag) => !hasTag({ tags }, tag))

  // The clicked button leaves the page, so the focus needs a new home.
  const pick = (action: () => void) => {
    action()
    inputRef.current?.focus()
  }

  return (
    <div className="field">
      <label htmlFor={id}>{t('editor.tags')}</label>
      {tags.length > 0 && (
        <ul className="library-chips">
          {tags.map((tag) => (
            <li key={tag}>
              {tag}
              <button type="button" className="is-quiet is-icon" aria-label={t('editor.removeTag', { tag })} onClick={() => pick(() => onRemove(tag))}>
                <PiXBold aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={text}
        autoComplete="off"
        placeholder={t('editor.tagPlaceholder')}
        aria-invalid={error !== null}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => (e.target.value.includes(',') ? onAdd(e.target.value) : onText(e.target.value))}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          onAdd(text)
        }}
      />
      {error && <p id={`${id}-error`} className="library-field-error" role="alert">{error}</p>}
      {suggestions.length > 0 && (
        <div className="library-suggestions" role="group" aria-label={t('editor.usedTags')}>
          {suggestions.map((tag) => (
            <button key={tag} type="button" aria-label={t('editor.addTag', { tag })} onClick={() => pick(() => onAdd(tag))}>
              <PiPlusBold aria-hidden="true" />
              {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
