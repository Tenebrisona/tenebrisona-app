import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PiPlusBold, PiTrashFill } from 'react-icons/pi'
import { COLLECTION_NAME_MAX_LENGTH } from '../../shared/asset-metadata'
import type { Collection } from '../../shared/asset-metadata'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Investigation } from '../../shared/types/investigation.types'
import Modal from '../../shared/ui/modal/modal'
import { useCollectionsStore } from '../../state/collections.store'
import './batch.css'

type Run = (change: () => Promise<unknown>) => Promise<boolean>

function InvestigationSelect({ value, investigations, onChange }: {
  value: number | null
  investigations: Investigation[]
  onChange: (id: number | null) => void
}) {
  return (
    <label className="field">
      {t('library.collection.investigation')}
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">{t('library.collection.noInvestigation')}</option>
        {investigations.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
      </select>
    </label>
  )
}

function CollectionItem({ collection, investigations, run, onRemoved }: {
  collection: Collection
  investigations: Investigation[]
  run: Run
  onRemoved: () => void
}) {
  const [name, setName] = useState(collection.name)
  const [investigationId, setInvestigationId] = useState(collection.investigation_id)
  const [isDeleting, setDeleting] = useState(false)
  const { update, remove } = useCollectionsStore.getState()
  const isChanged = name.trim() !== collection.name || investigationId !== collection.investigation_id

  const save = (e: FormEvent) => {
    e.preventDefault()
    if (isChanged && name.trim() !== '') void run(() => update(collection.id, { name: name.trim(), investigation_id: investigationId }))
  }

  return (
    <li>
      <form className="collection-form" onSubmit={save}>
        <label className="field">
          {t('library.collection.name')}
          <input type="text" value={name} maxLength={COLLECTION_NAME_MAX_LENGTH} onChange={(e) => setName(e.target.value)} />
        </label>
        <InvestigationSelect value={investigationId} investigations={investigations} onChange={setInvestigationId} />
        <button type="submit" aria-disabled={!isChanged || name.trim() === ''} aria-label={t('library.collection.saveOf', { name: collection.name })}>
          {t('library.collection.save')}
        </button>
        {isDeleting ? (
          <button type="button" autoFocus className="is-danger" onClick={() => void run(() => remove(collection.id)).then((isDone) => isDone && onRemoved())}>
            {t('library.collection.confirmDelete')}
          </button>
        ) : (
          <button
            type="button"
            className="is-quiet is-danger is-icon"
            aria-label={t('library.collection.deleteOf', { name: collection.name })}
            title={t('library.collection.delete')}
            onClick={() => setDeleting(true)}
          >
            <PiTrashFill aria-hidden="true" />
          </button>
        )}
      </form>
    </li>
  )
}

/** Creates, renames, links and deletes the collections. */
export default function CollectionsModal({ onClose }: { onClose: () => void }) {
  useLocale()
  const collections = useCollectionsStore((s) => s.collections)
  const [investigations, setInvestigations] = useState<Investigation[]>([])
  const [name, setName] = useState('')
  const [investigationId, setInvestigationId] = useState<number | null>(null)
  const [hasFailed, setFailed] = useState(false)
  const nameField = useRef<HTMLInputElement>(null)

  useEffect(() => {
    window.api.getInvestigations().then(setInvestigations, (cause: unknown) => console.error('[Library]', cause))
  }, [])

  const run: Run = async (change) => {
    setFailed(false)
    try {
      await change()
      return true
    } catch (cause) {
      console.error('[Library]', cause)
      setFailed(true)
      return false
    }
  }

  const create = async (e: FormEvent) => {
    e.preventDefault()
    const data = { name: name.trim(), investigation_id: investigationId }
    if (data.name !== '' && (await run(() => useCollectionsStore.getState().create(data)))) setName('')
  }

  return (
    <Modal title={t('library.collection.title')} onClose={onClose}>
      <div className="collection-manager">
        <p className="hint">{t('library.collection.intro')}</p>
        <form className="collection-form" onSubmit={(e) => void create(e)}>
          <label className="field">
            {t('library.collection.newName')}
            <input ref={nameField} type="text" value={name} maxLength={COLLECTION_NAME_MAX_LENGTH} onChange={(e) => setName(e.target.value)} />
          </label>
          <InvestigationSelect value={investigationId} investigations={investigations} onChange={setInvestigationId} />
          <button type="submit" aria-disabled={name.trim() === ''}>
            <PiPlusBold aria-hidden="true" />
            {t('library.collection.create')}
          </button>
        </form>
        {hasFailed && <p className="message is-error" role="alert">{t('library.collection.failed')}</p>}
        {collections.length === 0 ? (
          <p className="hint">{t('library.collection.none')}</p>
        ) : (
          <ul>
            {collections.map((collection) => (
              <CollectionItem key={collection.id} collection={collection} investigations={investigations} run={run} onRemoved={() => nameField.current?.focus()} />
            ))}
          </ul>
        )}
        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </Modal>
  )
}
