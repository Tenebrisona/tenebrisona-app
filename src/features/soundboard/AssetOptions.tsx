import type { Asset, AssetType } from '../../shared/types/investigation.types'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

const GROUPS: AssetType[] = ['music', 'ambience', 'sfx', 'voice']

/** The sounds of the library as options of a select, by type. */
export default function AssetOptions({ assets }: { assets: Asset[] }) {
  useLocale()
  return GROUPS.map((type) => {
    const group = assets.filter((asset) => asset.type === type)
    return group.length > 0 && (
      <optgroup key={type} label={t(`sounds.${type}`)}>
        {group.map((asset) => <option key={asset.id} value={asset.id}>{asset.title}</option>)}
      </optgroup>
    )
  })
}
