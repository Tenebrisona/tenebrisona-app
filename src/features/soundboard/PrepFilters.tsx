import { MYTHOS_AFFINITIES, SFX_CATEGORIES, SPACE_KINDS } from '../../shared/asset-metadata'
import type { SoundFilters } from '../../shared/sounds'
import type { Asset } from '../../shared/types/investigation.types'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type PrepFiltersProps = {
  /** Only what some of them has is offered. */
  sounds: readonly Asset[]
  filters: SoundFilters
  onChange: (change: Partial<SoundFilters>) => void
}

/** PrepFilters — finds a sound of the table in Preparo. It changes nothing in Ao Vivo. */
export default function PrepFilters({ sounds, filters, onChange }: PrepFiltersProps) {
  useLocale()
  const choices = [
    { key: 'category', label: t('loadout.category'), all: t('loadout.allCategories'), options: SFX_CATEGORIES.filter((value) => sounds.some((a) => a.sfx_category === value)).map((value) => ({ value, label: t(`grimoire.sfx.${value}`) })) },
    { key: 'space', label: t('loadout.space'), all: t('loadout.allSpaces'), options: SPACE_KINDS.filter((value) => sounds.some((a) => a.space_kind === value)).map((value) => ({ value, label: t(`grimoire.space.${value}`) })) },
    { key: 'affinity', label: t('loadout.affinity'), all: t('loadout.allAffinities'), options: MYTHOS_AFFINITIES.filter((value) => sounds.some((a) => a.mythos_affinity === value)).map((value) => ({ value, label: t(`grimoire.mythos.${value}`) })) }
  ].filter(({ key, options }) => options.length > 0 || filters[key as 'space'] !== null)

  return (
    <div className="prep-filters">
      <input
        type="search"
        aria-label={t('picker.search')}
        placeholder={t('picker.search')}
        value={filters.query}
        autoComplete="off"
        onChange={(e) => onChange({ query: e.target.value })}
      />
      {choices.map(({ key, label, all, options }) => (
        <select key={key} aria-label={label} value={filters[key as 'space'] ?? ''} onChange={(e) => onChange({ [key]: e.target.value || null })}>
          <option value="">{all}</option>
          {options.map(({ value, label: name }) => <option key={value} value={value}>{name}</option>)}
        </select>
      ))}
    </div>
  )
}
