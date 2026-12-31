import { useEffect, useState } from 'react'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { usePhoneNewsStore } from '../../state/phone-link'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import WhisperMenu from './WhisperMenu'
import './whispers.css'

/** A change of Sanity is also in the list, and in the timeline: the card only says where it came from. */
const CHANGE_MS = 8000

/** What the players did in their phones, one at a time. A letter waits for the Keeper; a change of Sanity leaves by itself. */
export default function PhoneNews() {
  useLocale()
  const news = usePhoneNewsStore((s) => s.news)
  const dismiss = usePhoneNewsStore((s) => s.dismiss)
  const investigators = useInvestigatorsStore((s) => s.investigators)
  const [replyTo, setReplyTo] = useState<number | null>(null)
  const item = news.find(({ kind }) => kind === 'letter') ?? news.at(0)
  const passingId = item?.kind === 'sanity' ? item.id : null
  const recipient = investigators.find(({ id }) => id === replyTo)

  useEffect(() => {
    if (passingId === null) return
    const timer = setTimeout(() => dismiss(passingId), CHANGE_MS)
    return () => clearTimeout(timer)
  }, [passingId, dismiss])

  return (
    <>
      <div className="phone-news-place" role="status" aria-label={t('whispers.news')}>
        {item && (
          <div key={item.id} className="phone-news">
            {item.kind === 'letter' ? (
              <>
                <p>{t('whispers.newsLetter', { name: item.name })}</p>
                <blockquote>{item.text}</blockquote>
              </>
            ) : item.kind === 'death' ? (
              <p>{t('whispers.newsDeath', { name: item.name })}</p>
            ) : (
              <p>{t(item.change < 0 ? 'whispers.newsLost' : 'whispers.newsGained', { name: item.name, points: Math.abs(item.change) })}</p>
            )}
            <div className="phone-news-actions">
              <span>{news.length > 1 && t('whispers.newsMore', { count: news.length - 1 })}</span>
              {item.kind === 'letter' && (
                <button
                  type="button"
                  data-ui-sound="small"
                  onClick={() => {
                    setReplyTo(item.investigatorId)
                    dismiss(item.id)
                  }}
                >
                  {t('whispers.newsReply')}
                </button>
              )}
              <button type="button" data-ui-sound="small" onClick={() => dismiss(item.id)}>{t('whispers.newsDismiss')}</button>
            </div>
          </div>
        )}
      </div>
      {recipient && <WhisperMenu investigator={recipient} onClose={() => setReplyTo(null)} />}
    </>
  )
}
