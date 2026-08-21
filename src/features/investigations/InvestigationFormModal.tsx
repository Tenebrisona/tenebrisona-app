import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { NOTES_MAX_LENGTH, TITLE_MAX_LENGTH } from '../../shared/types/investigation.types'
import type { Investigation } from '../../shared/types/investigation.types'
import type { InvestigationInput } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'
import { typeLabel } from './investigation-list'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type InvestigationFormModalProps = {
  /** Leave it out to create a new one. */
  investigation?: Investigation
  onSave: (data: InvestigationInput) => Promise<void>
  onClose: () => void
}

export default function InvestigationFormModal({ investigation, onSave, onClose }: InvestigationFormModalProps) {
  useLocale()
  const [title, setTitle] = useState(investigation?.title ?? '')
  const [type, setType] = useState<Investigation['type']>(investigation?.type ?? 'campaign')
  const [notes, setNotes] = useState(investigation?.notes ?? '')
  const [titleMissing, setTitleMissing] = useState(false)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const id = useId()

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (saving) return
    if (title.trim() === '') {
      setTitleMissing(true)
      document.getElementById(`${id}-title`)?.focus()
      return
    }
    setFailed(false)
    setSaving(true)
    try {
      await onSave({ title: title.trim(), type, notes: notes.trim() })
      onClose()
    } catch (cause) {
      console.error('[Investigations]', cause)
      setFailed(true)
      setSaving(false)
    }
  }

  return (
    <Modal title={t(investigation ? 'investigations.editTitle' : 'investigations.newInvestigation')} onClose={onClose}>
      <form className="inv-form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="field">
          <label htmlFor={`${id}-title`}>{t('investigations.titleField')}</label>
          <input
            id={`${id}-title`}
            type="text"
            value={title}
            maxLength={TITLE_MAX_LENGTH}
            autoComplete="off"
            required
            aria-invalid={titleMissing}
            aria-describedby={titleMissing ? `${id}-title-error` : undefined}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              setTitle(e.target.value)
              setTitleMissing(false)
            }}
          />
          {titleMissing && (
            <p id={`${id}-title-error`} className="inv-field-error" role="alert">{t('investigations.titleMissing')}</p>
          )}
        </div>

        <fieldset className="field inv-type-field">
          <legend>{t('investigations.typeField')}</legend>
          <div className="inv-type-options">
            {(['campaign', 'oneshot'] as const).map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name={`${id}-type`}
                  value={value}
                  checked={type === value}
                  onChange={() => setType(value)}
                />
                {typeLabel(value)}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="field">
          <label htmlFor={`${id}-notes`}>{t('investigations.notes')}</label>
          <textarea
            id={`${id}-notes`}
            rows={3}
            value={notes}
            maxLength={NOTES_MAX_LENGTH}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {failed && (
          <p className="message is-error" role="alert">{t('investigations.saveFailed')}</p>
        )}

        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" data-ui-sound="small" className="is-primary" disabled={saving}>
            {t(investigation ? 'investigations.save' : 'investigations.create')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
