import type { ReactNode } from 'react'
import { PiXBold } from 'react-icons/pi'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

type NoticeProps = {
  tone?: 'is-error' | 'is-success'
  onClose: () => void
  children: ReactNode
}

/** A message that stays until the Keeper closes it. */
export default function Notice({ tone, onClose, children }: NoticeProps) {
  useLocale()
  return (
    <div className={`message library-notice ${tone ?? ''}`} role={tone === 'is-error' ? 'alert' : undefined}>
      <p>{children}</p>
      <button type="button" className="is-quiet is-icon" aria-label={t('library.closeNotice')} onClick={onClose}>
        <PiXBold aria-hidden="true" />
      </button>
    </div>
  )
}
