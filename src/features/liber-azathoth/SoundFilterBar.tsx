import type { RefObject } from 'react'
import { PiMagnifyingGlassBold, PiXBold } from 'react-icons/pi'
import type { AssetType } from '../../shared/types/investigation.types'
import { NO_FILTERS, TYPE_LABELS } from './sounds'
import type { SoundFilters } from './sounds'

const TYPES = [['all', 'Todos'], ...Object.entries(TYPE_LABELS)] as [AssetType | 'all', string][]

type SoundFilterBarProps = {
  filters: SoundFilters
  /** Every tag in use. */
  tags: string[]
  searchRef: RefObject<HTMLInputElement | null>
  onChange: (filters: SoundFilters) => void
}

export default function SoundFilterBar({ filters, tags, searchRef, onChange }: SoundFilterBarProps) {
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
          aria-label="Buscar por nome ou tag"
          placeholder="Nome ou tag"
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
          <button type="button" className="is-quiet is-icon" aria-label="Limpar busca" onClick={clear}>
            <PiXBold aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="segments" role="group" aria-label="Tipo de som">
        {TYPES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filters.type === value}
            onClick={() => onChange({ ...filters, type: value })}
          >
            {label}
          </button>
        ))}
      </div>
      {tags.length > 0 && (
        <select
          className="library-tag-filter"
          aria-label="Filtrar por tag"
          value={filters.tag ?? ''}
          onChange={(e) => onChange({ ...filters, tag: e.target.value || null })}
        >
          <option value="">Todas as tags</option>
          {tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
        </select>
      )}
    </div>
  )
}
