import { useState } from 'react'
import { PiDownloadSimpleBold, PiPlusBold, PiXBold } from 'react-icons/pi'
import { selectLibrary, useAudioStore } from '../../state/audio.store'
import { useLoadoutStore } from '../../state/loadout.store'
import { addIds, toggleId } from '../../state/session-loadout'
import type { Collection } from '../../shared/asset-metadata'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import { isEffect } from '../../shared/sounds'
import type { Asset } from '../../shared/types/investigation.types'
import MissingBadge from '../../shared/ui/missing-badge/missing-badge'
import Modal from '../../shared/ui/modal/modal'
import MoveButtons from './MoveButtons'
import SoundIcon from './SoundIcon'
import SoundPickerModal from './SoundPickerModal'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

const EFFECT_KEYS = SESSION_SHORTCUTS.effects.keys

type RepertoireModalProps = {
  /** The one linked to the investigation. */
  collection?: Collection
  onClose: () => void
}

/** RepertoireModal — the sounds that the Keeper put on the table, in order. Each change is saved at once. */
export default function RepertoireModal({ collection, onClose }: RepertoireModalProps) {
  useLocale()
  const assets = useAudioStore((s) => s.assets)
  const { assetIds, setSounds } = useLoadoutStore()
  const [isPicking, setIsPicking] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)
  const library = selectLibrary(assets)
  const chosen = assetIds.flatMap((id) => library.find((asset) => asset.id === id) ?? [])
  const groups = [
    { id: 'effects', sounds: chosen.filter(({ type }) => isEffect(type)) },
    { id: 'loops', sounds: chosen.filter(({ type }) => !isEffect(type)) }
  ] as const

  const save = (ids: number[]) => {
    setHasFailed(false)
    setSounds(ids).catch((cause: unknown) => {
      console.error('[Repertoire]', cause)
      setHasFailed(true)
    })
  }
  /** Two sounds change places; the ones of the other group between them stay where they are. */
  const swap = (a: Asset, b: Asset) => save(assetIds.map((id) => (id === a.id ? b.id : id === b.id ? a.id : id)))

  return (
    <Modal title={t('loadout.title')} onClose={onClose}>
      <div className="repertoire">
        <div className="repertoire-bar">
          <button type="button" className="is-primary" onClick={() => setIsPicking(true)}><PiPlusBold aria-hidden="true" />{t('sounds.addSounds')}</button>
          <button type="button" disabled={!collection} title={collection ? undefined : t('loadout.importNone')} onClick={() => collection && save(addIds(assetIds, collection.asset_ids))}>
            <PiDownloadSimpleBold aria-hidden="true" />{collection ? t('loadout.importNamed', { name: collection.name }) : t('loadout.import')}
          </button>
        </div>
        <p className="hint">{t('loadout.titleHint')}</p>
        {hasFailed && <p className="message is-error" role="alert">{t('loadout.saveFailed')}</p>}
        <div className="repertoire-groups">
          {groups.map(({ id: group, sounds }) => (
            <section key={group} aria-label={t(`loadout.${group}`)}>
              <h3>{t(`loadout.${group}`)} <span className="numeric">{sounds.length}</span></h3>
              {sounds.length === 0 && <p className="hint">{t(`loadout.${group}Empty`)}</p>}
              <ol className="repertoire-list">
                {sounds.map((asset, index) => (
                  <li key={asset.id}>
                    {group === 'effects' && <span className="repertoire-key">{EFFECT_KEYS[index] && <kbd>{EFFECT_KEYS[index]}</kbd>}</span>}
                    <SoundIcon type={asset.type} />
                    <span className="repertoire-name">{asset.title} {asset.missing_flag === 1 && <MissingBadge />}</span>
                    <MoveButtons name={asset.title} index={index} count={sounds.length} onMove={(step) => swap(asset, sounds[index + step])} />
                    <button type="button" className="is-icon is-quiet" aria-label={t('sounds.removeNamed', { name: asset.title })} onClick={() => save(toggleId(assetIds, asset.id))}><PiXBold aria-hidden="true" /></button>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
        <div className="actions">
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('picker.done')}</button>
        </div>
      </div>
      {isPicking && (
        <SoundPickerModal title={t('sounds.addSounds')} sounds={library} chosen={new Set(assetIds)} isMany onPick={({ id }) => save(toggleId(assetIds, id))} onClose={() => setIsPicking(false)} />
      )}
    </Modal>
  )
}
