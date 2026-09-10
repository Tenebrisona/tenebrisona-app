import type { RefObject } from 'react'
import { PiMagnifyingGlassBold, PiXBold } from 'react-icons/pi'
import type { AssetType } from '../../shared/types/investigation.types'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import { ASSET_TYPES, NO_FILTERS, typeLabel } from './sounds'
import type { SoundFilters } from './sounds'

const TYPES: readonly (AssetType | 'all')[] = ['all', ...ASSET_TYPES]

type SoundFilterBarProps = {
  filters: SoundFilters
  /** Every tag in use. */
  tags: string[]
  searchRef: RefObject<HTMLInputElement | null>
  onChange: (filters: SoundFilters) => void
}

export default function SoundFilterBar({ filters, tags, searchRef, onChange }: SoundFilterBarProps) {
  useLocale()
  const clear = () => {
    onChange({ ...filters, query: NO_FILTERS.query })
    searchRef.current?.focus()
  }

  return (
    <div className="library-filters" role="search">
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
          onChange={(e) => onChange({ ...filters, query: e.target.value })}
          onKeyDown={(e) => {
            // With nothing to clear, Esc leaves the library, like everywhere else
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
          <button
            key={value}
            type="button"
            data-ui-sound="small"
            aria-pressed={filters.type === value}
            onClick={() => onChange({ ...filters, type: value })}
          >
            {value === 'all' ? t('library.all') : typeLabel(value)}
          </button>
        ))}
      </div>
      {tags.length > 0 && (
        <select
          className="library-tag-filter"
          aria-label={t('library.filterByTag')}
          value={filters.tag ?? ''}
          onChange={(e) => onChange({ ...filters, tag: e.target.value || null })}
        >
          <option value="">{t('library.allTags')}</option>
          {tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
        </select>
      )}
    </div>
  )
}
