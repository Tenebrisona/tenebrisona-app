import type { Asset, AssetType } from '../../shared/types/investigation.types'

const GROUPS: { type: AssetType; label: string }[] = [
  { type: 'music', label: 'Música' },
  { type: 'ambience', label: 'Ambiente' },
  { type: 'sfx', label: 'Efeito' },
  { type: 'voice', label: 'Voz' }
]

/** The sounds of the library as options of a select, by type. */
export default function AssetOptions({ assets }: { assets: Asset[] }) {
  return GROUPS.map(({ type, label }) => {
    const group = assets.filter((asset) => asset.type === type)
    return group.length > 0 && (
      <optgroup key={type} label={label}>
        {group.map((asset) => <option key={asset.id} value={asset.id}>{asset.title}</option>)}
      </optgroup>
    )
  })
}
