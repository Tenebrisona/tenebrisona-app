import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { PiChecksBold, PiFunnelFill, PiGearFill, PiMagnifyingGlassBold, PiXBold } from 'react-icons/pi'
import { ERAS, MYTHOS_AFFINITIES, SFX_CATEGORIES } from '../../shared/asset-metadata'
import type { Collection } from '../../shared/asset-metadata'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { hasTag } from '../../shared/tags'
import type { AssetType } from '../../shared/types/investigation.types'
import { ASSET_TYPES, NO_FILTERS, SORTS, countPanelFilters, typeLabel } from '../../shared/sounds'
import type { SoundFilters, SoundSort } from '../../shared/sounds'
import './filters.css'

const TYPES: readonly (AssetType | 'all')[] = ['all', ...ASSET_TYPES]
const FLAGS = ['favorites', 'missing', 'untagged', 'uncovered', 'tuned'] as const
const USAGES = [['all', 'library.filter.usageAll'], ['used', 'library.filter.used'], ['unused', 'library.filter.unused']] as const

type SoundFilterBarProps = {
  filters: SoundFilters
  sort: SoundSort
  /** Every tag in use. */
  tags: string[]
  collections: Collection[]
  searchRef: RefObject<HTMLInputElement | null>
  onChange: (filters: SoundFilters) => void
  onSort: (sort: SoundSort) => void
  onManageCollections: () => void
  onSelectAll: () => void
}

/** One choice of a list, or any. */
function Choice<T extends string>({ label, any, value, values, text, onChange }: {
  label: string
  any: string
  value: T | null
  values: readonly T[]
  text: (value: T) => string
  onChange: (value: T | null) => void
}) {
  return (
    <label className="field">
      {label}
      <select value={value ?? ''} onChange={(e) => onChange((e.target.value || null) as T | null)}>
        <option value="">{any}</option>
        {values.map((one) => <option key={one} value={one}>{text(one)}</option>)}
      </select>
    </label>
  )
}

export default function SoundFilterBar(props: SoundFilterBarProps) {
  const { filters, sort, tags, collections, searchRef, onChange, onSort, onManageCollections, onSelectAll } = props
  useLocale()
  const [isOpen, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const active = countPanelFilters(filters)
  const set = (change: Partial<SoundFilters>) => onChange({ ...filters, ...change })
  const clear = () => {
    set({ query: NO_FILTERS.query })
    searchRef.current?.focus()
  }

  // A click anywhere else closes the panel
  useEffect(() => {
    if (!isOpen) return
    const close = (e: PointerEvent) => {
      const target = e.target as Node
      if (!panel.current?.contains(target) && !toggle.current?.contains(target)) setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [isOpen])

  return (
    <div className="library-filter-bar" role="search">
      <div className="library-filters">
        <div className="library-search">
          <PiMagnifyingGlassBold aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            aria-label={t('library.searchLabel')}
            placeholder={t('library.searchPlaceholder')}
            autoComplete="off"
            spellCheck={false}
            value={filters.query}
            onChange={(e) => set({ query: e.target.value })}
            onKeyDown={(e) => {
              // With nothing to clear, Esc goes on, like everywhere else
              if (e.key !== 'Escape' || filters.query === '') return
              e.preventDefault()
              e.stopPropagation()
              clear()
            }}
          />
          {filters.query !== '' && (
            <button type="button" className="is-quiet is-icon" aria-label={t('library.clearSearch')} onClick={clear}>
              <PiXBold aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="segments" role="group" aria-label={t('library.soundType')}>
          {TYPES.map((value) => (
            <button key={value} type="button" data-ui-sound="small" aria-pressed={filters.type === value} onClick={() => set({ type: value })}>
              {value === 'all' ? t('library.all') : typeLabel(value)}
            </button>
          ))}
        </div>
      </div>
      <div
        className="library-filters"
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !isOpen) return
          e.preventDefault()
          e.stopPropagation()
          setOpen(false)
          toggle.current?.focus()
        }}
      >
        <select
          aria-label={t('library.filter.collection')}
          value={filters.collection ?? ''}
          onChange={(e) => set({ collection: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">{t('library.filter.wholeGrimoire')}</option>
          {collections.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
        <button
          type="button"
          className="is-quiet is-icon"
          aria-label={t('library.filter.manageCollections')}
          title={t('library.filter.manageCollections')}
          onClick={onManageCollections}
        >
          <PiGearFill aria-hidden="true" />
        </button>
        <select className="library-sort" aria-label={t('library.filter.sort')} value={sort} onChange={(e) => onSort(e.target.value as SoundSort)}>
          {SORTS.map((value) => <option key={value} value={value}>{t(`library.filter.sort.${value}`)}</option>)}
        </select>
        <button ref={toggle} type="button" aria-expanded={isOpen} aria-controls="library-filter-panel" onClick={() => setOpen(!isOpen)}>
          <PiFunnelFill aria-hidden="true" />
          {active > 0 ? t('library.filter.buttonCount', { count: active }) : t('library.filter.button')}
        </button>
        <button
          type="button"
          className="is-quiet is-icon"
          aria-label={t('library.filter.selectAll')}
          title={t('library.filter.selectAll')}
          onClick={onSelectAll}
        >
          <PiChecksBold aria-hidden="true" />
        </button>
        {/* The last one before the list, which Tab goes to next */}
        {tags.length > 0 && (
          <select
            className="library-tag-filter"
            aria-label={t('library.filterByTag')}
            value={filters.tags.length > 1 ? 'many' : filters.tags[0] ?? ''}
            onChange={(e) => {
              const tag = e.target.value
              set({ tags: tag === '' ? [] : hasTag({ tags: [...filters.tags] }, tag) ? filters.tags : [...filters.tags, tag] })
            }}
          >
            <option value="">{t('library.allTags')}</option>
            {filters.tags.length > 1 && <option value="many" disabled>{t('library.filter.tagCount', { count: filters.tags.length })}</option>}
            {tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
          </select>
        )}
        {isOpen && (
          <div ref={panel} id="library-filter-panel" className="library-filter-panel" role="group" aria-label={t('library.filter.panel')}>
            <div className="library-filter-flags">
              {FLAGS.map((flag) => (
                <label key={flag}>
                  <input type="checkbox" checked={filters[flag]} onChange={(e) => set({ [flag]: e.target.checked })} />
                  {t(`library.filter.${flag}`)}
                </label>
              ))}
            </div>
            <label className="field">
              {t('library.filter.usage')}
              <select value={filters.usage} onChange={(e) => set({ usage: e.target.value as SoundFilters['usage'] })}>
                {USAGES.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
              </select>
            </label>
            <Choice
              label={t('library.filter.era')} any={t('library.filter.anyEra')} value={filters.era} values={ERAS}
              text={(value) => t(`grimoire.era.${value}`)} onChange={(era) => set({ era })}
            />
            <Choice
              label={t('library.filter.category')} any={t('library.filter.anyCategory')} value={filters.category} values={SFX_CATEGORIES}
              text={(value) => t(`grimoire.sfx.${value}`)} onChange={(category) => set({ category })}
            />
            <Choice
              label={t('library.filter.affinity')} any={t('library.filter.anyAffinity')} value={filters.affinity} values={MYTHOS_AFFINITIES}
              text={(value) => t(`grimoire.mythos.${value}`)} onChange={(affinity) => set({ affinity })}
            />
          </div>
        )}
      </div>
      {/* The search, the type and the collection are cleared in their own controls, and the row costs a sound of the list */}
      {(filters.tags.length > 0 || active > 0) && (
        <div className="library-active">
          {filters.tags.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-label={t('library.filter.removeTag', { tag })}
              onClick={() => set({ tags: filters.tags.filter((other) => other !== tag) })}
            >
              <span>{tag}</span>
              <PiXBold aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            className="is-quiet"
            onClick={() => {
              onChange(NO_FILTERS)
              searchRef.current?.focus()
            }}
          >
            {t('library.filter.clearAll')}
          </button>
        </div>
      )}
    </div>
  )
}
