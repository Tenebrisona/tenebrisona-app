import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { PiCheckBold, PiPlayFill, PiPlusBold, PiStarBold, PiStarFill, PiStopFill } from 'react-icons/pi'
import { useAssetPreview } from '../../audio/useAssetPreview'
import { useAudioStore } from '../../state/audio.store'
import { useCollectionsStore } from '../../state/collections.store'
import { ERAS } from '../../shared/asset-metadata'
import type { Era } from '../../shared/asset-metadata'
import { formatDuration } from '../../shared/format-time'
import { missingFileMessage } from '../../shared/missing-file'
import { ASSET_TYPES, NO_FILTERS, countSounds, filterSounds, sortByTitle, sortSounds, typeLabel } from '../../shared/sounds'
import type { SoundFilters } from '../../shared/sounds'
import type { Asset } from '../../shared/types/investigation.types'
import MissingBadge from '../../shared/ui/missing-badge/missing-badge'
import Modal from '../../shared/ui/modal/modal'
import SoundIcon from './SoundIcon'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './sound-picker.css'

/** More rows than anyone reads: the search finds the rest. */
const SHOWN = 100

export type SoundPickerModalProps = {
  title: string
  /** What may be chosen. */
  sounds: readonly Asset[]
  chosen: ReadonlySet<number>
  /** Stays open, so that many are picked in a row. Otherwise the first one closes it. */
  isMany?: boolean
  /** How many fit; the others can only be taken out. */
  limit?: number
  /** For a sound that is a secret: a preview is heard by the whole table. */
  isSecret?: boolean
  onPick: (asset: Asset) => void
  onClose: () => void
}

/** SoundPickerModal — finds a sound of the Liber by everything written about it, and lets it be heard before it is chosen. */
export default function SoundPickerModal({ title, sounds, chosen, isMany = false, limit = Infinity, isSecret = false, onPick, onClose }: SoundPickerModalProps) {
  useLocale()
  const collections = useCollectionsStore((s) => s.collections)
  const loadCollections = useCollectionsStore((s) => s.load)
  const checkFiles = useAudioStore((s) => s.checkFiles)
  const [filters, setFilters] = useState<SoundFilters>(NO_FILTERS)
  const [failed, setFailed] = useState<Asset | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const { playingId, toggle, stop } = useAssetPreview((asset) => {
    void checkFiles()
    setFailed(asset)
  })
  useEffect(() => {
    loadCollections().catch((cause: unknown) => console.error('[SoundPicker]', cause))
  }, [loadCollections])

  const types = ASSET_TYPES.filter((type) => sounds.some((asset) => asset.type === type))
  const eras = ERAS.filter((era) => sounds.some((asset) => asset.era === era))
  const byTitle = useMemo(() => sortByTitle(sounds), [sounds])
  const wanted = useDeferredValue(filters)
  const found = useMemo(() => {
    const members = collections.find(({ id }) => id === wanted.collection)?.asset_ids
    return sortSounds(filterSounds(byTitle, wanted, { members: members && new Set(members) }), 'relevance', wanted.query)
  }, [byTitle, wanted, collections])
  const change = (data: Partial<SoundFilters>) => setFilters((now) => ({ ...now, ...data }))

  const pick = (asset: Asset) => {
    onPick(asset)
    if (isMany) return
    stop()
    onClose()
  }

  const rows = () => [...(list.current?.querySelectorAll<HTMLButtonElement>('.sound-row-pick') ?? [])]
  const move = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step || e.target instanceof HTMLSelectElement) return
    e.preventDefault()
    const all = rows()
    const at = all.findIndex((row) => row.parentElement?.contains(document.activeElement))
    // Up from the first row goes back to the search
    if (at === 0 && step === -1) document.querySelector<HTMLElement>('.sound-picker input[type="search"]')?.focus()
    else (all[at + step] ?? all.at(-1))?.focus()
  }

  return (
    <Modal title={title} onClose={onClose}>
      <div className="sound-picker" onKeyDown={move}>
        <div className="sound-picker-bar">
          <input
            type="search"
            aria-label={t('picker.search')}
            placeholder={t('picker.search')}
            value={filters.query}
            autoComplete="off"
            onChange={(e) => change({ query: e.target.value })}
            onKeyDown={(e) => {
              // The first Esc clears the search. Enter never sends the form behind this window
              if (e.key === 'Escape' && filters.query !== '') {
                e.preventDefault()
                change({ query: '' })
              } else if (e.key === 'Enter') {
                e.preventDefault()
                if (wanted === filters && filters.query !== '' && found.length > 0) pick(found[0])
              }
            }}
          />
          <button type="button" className="is-icon" aria-label={t('picker.favorites')} title={t('picker.favorites')} aria-pressed={filters.favorites} onClick={() => change({ favorites: !filters.favorites })}>
            {filters.favorites ? <PiStarFill aria-hidden="true" /> : <PiStarBold aria-hidden="true" />}
          </button>
          {types.length > 1 && (
            <select aria-label={t('picker.type')} value={filters.type} onChange={(e) => change({ type: e.target.value as SoundFilters['type'] })}>
              <option value="all">{t('picker.allTypes')}</option>
              {types.map((type) => <option key={type} value={type}>{typeLabel(type)}</option>)}
            </select>
          )}
          {collections.length > 0 && (
            <select aria-label={t('picker.collection')} value={filters.collection ?? ''} onChange={(e) => change({ collection: e.target.value === '' ? null : Number(e.target.value) })}>
              <option value="">{t('picker.allCollections')}</option>
              {collections.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          )}
          {eras.length > 0 && (
            <select aria-label={t('picker.era')} value={filters.era ?? ''} onChange={(e) => change({ era: e.target.value === '' ? null : (e.target.value as Era) })}>
              <option value="">{t('picker.allEras')}</option>
              {eras.map((era) => <option key={era} value={era}>{t(`grimoire.era.${era}`)}</option>)}
            </select>
          )}
        </div>
        {failed && (
          <p className="message is-error" role="alert">
            {sounds.find(({ id }) => id === failed.id)?.missing_flag === 1 ? missingFileMessage(failed.title) : t('sounds.playFailed', { title: failed.title })}
          </p>
        )}
        {isSecret && <p className="hint">{t('picker.secretHint')}</p>}
        <p className="hint" role="status">
          {found.length > SHOWN ? t('picker.shown', { shown: SHOWN, count: found.length }) : countSounds(found.length)}
        </p>
        <ul ref={list} className="sound-rows">
          {found.slice(0, SHOWN).map((asset) => (
            <li key={asset.id} className="sound-row">
              {!isSecret && <button
                type="button"
                className="is-icon"
                aria-label={t(playingId === asset.id ? 'picker.stop' : 'picker.listen', { title: asset.title })}
                disabled={asset.missing_flag === 1 && playingId !== asset.id}
                onClick={() => {
                  setFailed(null)
                  void toggle(asset)
                }}
              >
                {playingId === asset.id ? <PiStopFill aria-hidden="true" /> : <PiPlayFill aria-hidden="true" />}
              </button>}
              <button type="button" className="sound-row-pick" aria-pressed={chosen.has(asset.id)} disabled={chosen.size >= limit && !chosen.has(asset.id)} onClick={() => pick(asset)}>
                <SoundIcon type={asset.type} />
                <SoundFacts asset={asset} />
                {isMany && (chosen.has(asset.id) ? <PiCheckBold aria-hidden="true" /> : <PiPlusBold aria-hidden="true" />)}
              </button>
            </li>
          ))}
        </ul>
        <div className="actions">
          <button type="button" data-ui-sound="small" className={isMany ? 'is-primary' : ''} onClick={onClose}>{t(isMany ? 'picker.done' : 'common.cancel')}</button>
        </div>
      </div>
    </Modal>
  )
}

/** The name of a sound, and what the Keeper wrote about it. */
function SoundFacts({ asset }: { asset: Asset }) {
  const { title, type, duration_ms, favorite, missing_flag, sfx_category, space_kind, mythos_affinity, era, character_name, transcript_cue, keeper_notes } = asset
  const note = transcript_cue ?? (keeper_notes || null)
  return (
    <span className="sound-facts">
      <span className="sound-facts-title">
        {title}
        {favorite === 1 && <PiStarFill className="sound-favorite" role="img" aria-label={t('picker.isFavorite')} />}
      </span>
      <span className="sound-facts-badges">
        <span className="badge">{typeLabel(type)}</span>
        {duration_ms !== null && <span className="badge">{formatDuration(duration_ms)}</span>}
        {sfx_category && <span className="badge">{t(`grimoire.sfx.${sfx_category}`)}</span>}
        {space_kind && <span className="badge">{t(`grimoire.space.${space_kind}`)}</span>}
        {mythos_affinity && <span className="badge">{t(`grimoire.mythos.${mythos_affinity}`)}</span>}
        {era && <span className="badge">{t(`grimoire.era.${era}`)}</span>}
        {character_name && <span className="badge">{character_name}</span>}
        {missing_flag === 1 && <MissingBadge />}
      </span>
      {note && <span className="sound-facts-note">{note}</span>}
    </span>
  )
}
