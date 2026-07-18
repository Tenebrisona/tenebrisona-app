import { useState } from 'react'
import { PiXBold } from 'react-icons/pi'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'

export interface Notice {
  text: string
  onRetry?: () => void
}

/**
 * What went wrong, one notice per message. In Ao Vivo they lie over the scenes
 * and loops, and take no room, so they can be put away; one that goes and comes
 * back is shown again.
 */
export default function Notices({ notices }: { notices: Notice[] }) {
  useLocale()
  const [closed, setClosed] = useState<string[]>([])
  const stillClosed = closed.filter((text) => notices.some((notice) => notice.text === text))
  if (stillClosed.length < closed.length) setClosed(stillClosed)
  const open = notices.filter(({ text }) => !stillClosed.includes(text))
  if (open.length === 0) return null

  return (
    <div className="session-notices">
      {open.map(({ text, onRetry }) => (
        <div key={text} className="message is-error" role="alert">
          <p>{text}</p>
          {onRetry && <button type="button" onClick={onRetry}>{t('common.retry')}</button>}
          <button type="button" className="is-icon is-quiet" aria-label={t('session.closeNotice')} onClick={() => setClosed([...stillClosed, text])}>
            <PiXBold aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}
