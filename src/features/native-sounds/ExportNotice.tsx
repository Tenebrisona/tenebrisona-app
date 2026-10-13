import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import type { PackExportResult } from '../../shared/types/ipc'

/** What the last export did. Nothing when the Keeper gave up. */
export default function ExportNotice({ result }: { result: PackExportResult }) {
  useLocale()
  if (result.status === 'canceled') return null
  if (result.status === 'empty') {
    return <p className="message" role="status">{t(result.missing.length > 0 ? 'nativeSounds.exportEmptyMissing' : 'nativeSounds.exportEmpty')}</p>
  }
  const { folder, missing, slots, bouts, stingers, voices } = result
  return (
    <div className={`message native-exported ${missing.length > 0 ? 'is-warning' : ''}`} role="status">
      <p>{t('nativeSounds.exportedTo', { folder })}</p>
      <p>{t('nativeSounds.contents', { slots, bouts, stingers, voices })}</p>
      {missing.length > 0 && <p>{t('nativeSounds.exportMissing', { names: missing.join(', ') })}</p>}
    </div>
  )
}
