import { useEffect, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { NOTES_MAX_LENGTH, TITLE_MAX_LENGTH } from '../../shared/types/investigation.types'
import type { Investigation } from '../../shared/types/investigation.types'
import type { NewInvestigation } from '../../shared/types/ipc'
import { ERAS } from '../../shared/asset-metadata'
import type { Era } from '../../shared/asset-metadata'
import { useCollectionsStore } from '../../state/collections.store'
import Modal from '../../shared/ui/modal/modal'
import { typeLabel } from './investigation-list'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type InvestigationFormModalProps = {
  /** Leave it out to create a new one. */
  investigation?: Investigation
  onSave: (data: NewInvestigation) => Promise<void>
  onClose: () => void
}

/** Makes a collection with the title of the investigation. */
const NEW_COLLECTION = 'new'

export default function InvestigationFormModal({ investigation, onSave, onClose }: InvestigationFormModalProps) {
  useLocale()
  const [title, setTitle] = useState(investigation?.title ?? '')
  const [type, setType] = useState<Investigation['type']>(investigation?.type ?? 'campaign')
  const [notes, setNotes] = useState(investigation?.notes ?? '')
  const [era, setEra] = useState<Era | ''>(investigation?.era ?? '')
  const [collection, setCollection] = useState(String(investigation?.default_collection_id ?? ''))
  const collections = useCollectionsStore((s) => s.collections)
  const loadCollections = useCollectionsStore((s) => s.load)
  useEffect(() => {
    loadCollections().catch((cause: unknown) => console.error('[Investigations]', cause))
  }, [loadCollections])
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
      const linked = collection === '' || collection === NEW_COLLECTION ? null : Number(collection)
      const isNewLink = linked !== null && linked !== (investigation?.default_collection_id ?? null)
      await onSave({
        title: title.trim(),
        type,
        notes: notes.trim(),
        era: era === '' ? null : era,
        // `create_collection` links its own
        ...(collection === NEW_COLLECTION ? { create_collection: true } : { default_collection_id: linked }),
        // Linking a collection is choosing what goes to the table. A repertoire already chosen stays
        ...(isNewLink && investigation?.soundboard_scope !== 'curated' && { soundboard_scope: 'collection' as const })
      })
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

        <div className="inv-pair">
          <div className="field">
            <label htmlFor={`${id}-era`}>{t('investigations.era')}</label>
            <select id={`${id}-era`} value={era} onChange={(e) => setEra(e.target.value as Era | '')}>
              <option value="">{t('investigations.noEra')}</option>
              {ERAS.map((value) => <option key={value} value={value}>{t(`grimoire.era.${value}`)}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-collection`}>{t('investigations.collection')}</label>
            <select id={`${id}-collection`} value={collection} aria-describedby={`${id}-collection-hint`} onChange={(e) => setCollection(e.target.value)}>
              <option value="">{t('investigations.noCollection')}</option>
              {!investigation && <option value={NEW_COLLECTION}>{t('investigations.newCollection')}</option>}
              {collections.map(({ id: value, name }) => <option key={value} value={value}>{name}</option>)}
            </select>
          </div>
          <p id={`${id}-collection-hint`} className="hint">{t('investigations.collectionHint')}</p>
        </div>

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
