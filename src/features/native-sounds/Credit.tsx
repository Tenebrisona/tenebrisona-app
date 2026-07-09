import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { AssetCredit } from '../../shared/types/investigation.types'

/** Who made a sound of a pack, and under which license. The address is only text: the app does not open pages. */
export default function Credit({ credit: { author, license, source_url, pack_name } }: { credit: AssetCredit }) {
  useLocale()
  return (
    <dl className="native-credit">
      <div><dt>{t('nativeSounds.author')}</dt><dd>{author}</dd></div>
      <div><dt>{t('nativeSounds.license')}</dt><dd>{license}</dd></div>
      <div><dt>{t('nativeSounds.pack')}</dt><dd>{pack_name}</dd></div>
      <div><dt>{t('nativeSounds.source')}</dt><dd>{source_url}</dd></div>
    </dl>
  )
}
