import { PiWarningFill } from 'react-icons/pi'
import { t } from '../../i18n'
import { useLocale } from '../../i18n/use-locale'
import './missing-badge.css'

/** Marks a sound whose file is not where the library left it. */
export default function MissingBadge() {
  useLocale()
  return (
    <span className="badge missing-badge">
      <PiWarningFill aria-hidden="true" />
      {t('library.missingBadge')}
    </span>
  )
}
