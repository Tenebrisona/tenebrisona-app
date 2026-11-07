import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { ERAS } from '../../shared/asset-metadata'
import type { Era } from '../../shared/asset-metadata'
import { t, tn } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { MAX_TAGS, TAG_MAX_LENGTH, listTags } from '../../shared/tags'
import type { Asset, AssetType } from '../../shared/types/investigation.types'
import type { AssetBatchPatch } from '../../shared/types/ipc'
import Modal from '../../shared/ui/modal/modal'
import { useCollectionsStore } from '../../state/collections.store'
import { countOverTagLimit, splitTags } from './batch'
import { ASSET_TYPES, typeLabel } from '../../shared/sounds'
import './batch.css'

type BatchEditModalProps = {
  assets: Asset[]
  /** Every tag in use. */
  tags: string[]
  onApply: (patch: AssetBatchPatch) => void
  onClose: () => void
}

/** The changes that many sounds take at once. What is left alone does not change. */
export default function BatchEditModal({ assets, tags, onApply, onClose }: BatchEditModalProps) {
  useLocale()
  const collections = useCollectionsStore((s) => s.collections)
  const listId = useId()
  const [type, setType] = useState('')
  const [era, setEra] = useState('')
  const [adding, setAdding] = useState('')
  const [removing, setRemoving] = useState('')
  const [addTo, setAddTo] = useState('')
  const [removeFrom, setRemoveFrom] = useState('')
  const [error, setError] = useState<string | null>(null)

  const add = splitTags(adding, tags)
  const remove = splitTags(removing, listTags(assets))
  const patch: AssetBatchPatch = {
    ...(type && { type: type as AssetType }),
    ...(era && { era: era === 'none' ? null : (era as Era) }),
    ...(add.length > 0 && { add_tags: add }),
    ...(remove.length > 0 && { remove_tags: remove }),
    ...(addTo && { add_to_collection: Number(addTo) }),
    ...(removeFrom && { remove_from_collection: Number(removeFrom) })
  }

  const apply = (e: FormEvent) => {
    e.preventDefault()
    if ([...add, ...remove].some((tag) => tag.length > TAG_MAX_LENGTH)) return setError(t('library.batch.tagTooLong', { max: TAG_MAX_LENGTH }))
    const over = countOverTagLimit(assets, add, remove)
    if (over > 0) return setError(tn('library.batch.tooManyTags', over, { max: MAX_TAGS }))
    onApply(patch)
  }

  const choices = (label: string, value: string, onChange: (value: string) => void) => (
    <label className="field">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t('library.batch.noCollection')}</option>
        {collections.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  )

  return (
    <Modal title={tn('library.batch.editTitle', assets.length)} onClose={onClose}>
      <form className="batch-form" onSubmit={apply}>
        <label className="field">
          {t('library.batch.type')}
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">{t('library.batch.keep')}</option>
            {ASSET_TYPES.map((value) => <option key={value} value={value}>{typeLabel(value)}</option>)}
          </select>
        </label>
        <label className="field">
          {t('library.batch.era')}
          <select value={era} onChange={(e) => setEra(e.target.value)}>
            <option value="">{t('library.batch.keep')}</option>
            <option value="none">{t('library.batch.noEra')}</option>
            {ERAS.map((value) => <option key={value} value={value}>{t(`grimoire.era.${value}`)}</option>)}
          </select>
        </label>
        <label className="field">
          {t('library.batch.addTags')}
          <input type="text" list={listId} value={adding} onChange={(e) => setAdding(e.target.value)} />
        </label>
        <label className="field">
          {t('library.batch.removeTags')}
          <input type="text" list={listId} value={removing} onChange={(e) => setRemoving(e.target.value)} />
        </label>
        <datalist id={listId}>{tags.map((tag) => <option key={tag} value={tag} />)}</datalist>
        <p className="hint is-wide">{t('library.batch.tagsHint')}</p>
        {collections.length > 0 && choices(t('library.batch.addCollection'), addTo, setAddTo)}
        {collections.length > 0 && choices(t('library.batch.removeCollection'), removeFrom, setRemoveFrom)}
        {error && <p className="message is-error is-wide" role="alert">{error}</p>}
        <div className="actions is-wide">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" data-ui-sound="small" className="is-primary" disabled={Object.keys(patch).length === 0}>
            {t('library.batch.apply')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
