import { useEffect, useId, useRef } from 'react'
import { NOTES_MAX_LENGTH } from '../../shared/types/investigation.types'
import type { Investigation } from '../../shared/types/investigation.types'
import { notesSections } from '../investigations/notes-text'
import { useNotesStore } from '../investigations/notes.store'
import NotesIndex from './NotesIndex'
import { formatNumber, t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

/** From here on, the Keeper is told how much still fits. */
const NEAR_LIMIT = NOTES_MAX_LENGTH * 0.9

type NotesEditorProps = {
  investigation: Investigation
  /** Starts with the cursor at the end of the text. */
  isFocused?: boolean
}

/** NotesEditor — the text of the dossier, saved while it is written, and a way to each of its sections. */
export default function NotesEditor({ investigation, isFocused = false }: NotesEditorProps) {
  useLocale()
  const { id, notes } = investigation
  const draft = useNotesStore((s) => s.drafts[id])
  const hasSaveError = useNotesStore((s) => s.hasSaveError)
  const write = useNotesStore((s) => s.write)
  const field = useId()
  const ref = useRef<HTMLTextAreaElement>(null)
  const text = draft ?? notes
  useEffect(() => () => void useNotesStore.getState().flush(), [])

  const goTo = (position: number) => {
    const area = ref.current
    if (!area) return
    // The browser only brings the cursor into view when the field gets the focus. From the end, the section lands at the top
    area.blur()
    area.scrollTop = area.scrollHeight
    area.setSelectionRange(position, position)
    area.focus()
  }
  useEffect(() => {
    if (isFocused) goTo(ref.current?.value.length ?? 0)
  }, [isFocused])

  return (
    <div className="dossier-notes">
      <h3><label htmlFor={field}>{t('dossier.notes')}</label></h3>
      <NotesIndex sections={notesSections(text)} onOpen={({ start }) => goTo(start)} />
      <textarea
        ref={ref}
        id={field}
        value={text}
        maxLength={NOTES_MAX_LENGTH}
        placeholder={t('dossier.placeholder')}
        aria-describedby={`${field}-state`}
        onChange={(e) => write(id, e.target.value)}
        onBlur={() => void useNotesStore.getState().flush()}
      />
      {hasSaveError
        ? <p id={`${field}-state`} className="message is-error" role="alert">{t('dossier.notSaved')}</p>
        : (
          <p id={`${field}-state`} className="hint">
            {t(draft === undefined ? 'dossier.saved' : 'dossier.saving')}{' '}
            {text.length < NEAR_LIMIT
              ? t('dossier.titleHint')
              : <span className="numeric">{t('dossier.length', { count: formatNumber(text.length), max: formatNumber(NOTES_MAX_LENGTH) })}</span>}
          </p>
        )}
    </div>
  )
}
