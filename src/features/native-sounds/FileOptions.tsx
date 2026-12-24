import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { Asset, AssetType } from '../../shared/types/investigation.types'

const TYPES: readonly AssetType[] = ['sfx', 'voice', 'ambience', 'music']

/** Every file that an effect can use, as options of a select: the library by type, and what is only of the effects. */
export default function FileOptions({ files }: { files: readonly Asset[] }) {
  useLocale()
  const groups = [
    ...TYPES.map((type) => ({
      label: t(`library.type.${type}`),
      group: files.filter((asset) => asset.is_native_only === 0 && asset.type === type)
    })),
    { label: t('nativeSounds.onlyInEffects'), group: files.filter((asset) => asset.is_native_only === 1) }
  ]
  return groups.map(({ label, group }) => group.length > 0 && (
    <optgroup key={label} label={label}>
      {group.map(({ id, title, missing_flag }) => (
        <option key={id} value={id}>{missing_flag === 1 ? t('nativeSounds.notFoundSuffix', { title }) : title}</option>
      ))}
    </optgroup>
  ))
}
