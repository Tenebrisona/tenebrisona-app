import { useState } from 'react'
import { PiListChecksFill } from 'react-icons/pi'
import { useCollectionsStore } from '../../state/collections.store'
import { useLoadoutStore } from '../../state/loadout.store'
import { SOUNDBOARD_SCOPES } from '../../shared/types/investigation.types'
import type { SoundboardScope } from '../../shared/types/investigation.types'
import { saveInvestigation, useInvestigationStore } from '../investigations/investigation.store'
import RepertoireModal from './RepertoireModal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

/** LoadoutBar — which sounds go to Ao Vivo, in Preparo. */
export default function LoadoutBar({ onOpenLibrary }: { onOpenLibrary?: () => void }) {
  useLocale()
  const investigation = useInvestigationStore((s) => s.activeInvestigation)
  const collections = useCollectionsStore((s) => s.collections)
  const { status, assetIds, load } = useLoadoutStore()
  const [isOpen, setIsOpen] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)
  if (!investigation) return null
  const { id, soundboard_scope: scope } = investigation
  const linked = collections.find((collection) => collection.id === investigation.default_collection_id)

  const save = async (data: Parameters<typeof saveInvestigation>[1]) => {
    setHasFailed(false)
    try {
      await saveInvestigation(id, data)
    } catch (cause) {
      console.error('[LoadoutBar]', cause)
      setHasFailed(true)
    }
  }
  const isWithoutCollection = scope === 'collection' && !linked

  return (
    <div className="loadout-bar">
      <div className="segments" role="group" aria-label={t('loadout.scope')}>
        {SOUNDBOARD_SCOPES.map((value: SoundboardScope) => (
          <button key={value} type="button" data-ui-sound="small" aria-pressed={scope === value} title={t(`loadout.hint_${value}`)} onClick={() => void save({ soundboard_scope: value })}>
            {t(`loadout.scope_${value}`)}
          </button>
        ))}
      </div>
      {scope === 'collection' && (
        <select
          aria-label={t('loadout.collection')}
          value={linked?.id ?? ''}
          onChange={(e) => void save({ default_collection_id: e.target.value === '' ? null : Number(e.target.value) })}
        >
          <option value="">{t('loadout.chooseCollection')}</option>
          {collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
        </select>
      )}
      <button type="button" disabled={status !== 'ready'} onClick={() => setIsOpen(true)}>
        <PiListChecksFill aria-hidden="true" />{t('loadout.build')} <span className="numeric">{assetIds.length}</span>
      </button>
      <div className="loadout-hint">
        <p className={`hint ${isWithoutCollection ? 'is-needed' : ''}`}>{t(isWithoutCollection ? 'loadout.hint_noCollection' : `loadout.hint_${scope}`)}</p>
        {onOpenLibrary && <button type="button" className="loadout-library" title={t('session.libraryHint')} onClick={onOpenLibrary}>{t('session.openLibrary')}</button>}
      </div>
      {hasFailed && <p className="message is-error" role="alert">{t('loadout.saveFailed')}</p>}
      {status === 'error' && (
        <div className="message is-error" role="alert">
          <p>{t('loadout.loadFailed')}</p>
          <button type="button" onClick={() => void load(id)}>{t('common.retry')}</button>
        </div>
      )}
      {isOpen && <RepertoireModal collection={linked} onClose={() => setIsOpen(false)} />}
    </div>
  )
}
