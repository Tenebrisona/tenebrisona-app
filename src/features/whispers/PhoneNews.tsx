import { useEffect, useState } from 'react'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { isPassing, usePhoneNewsStore } from '../../state/phone-link'
import type { PhoneNews as News } from '../../state/phone-link'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import WhisperMenu from './WhisperMenu'
import './whispers.css'

const CHANGE_MS = 8000

function describe(item: Exclude<News, { kind: 'letter' }>): string {
  const { name } = item
  switch (item.kind) {
    case 'death': return t('whispers.newsDeath', { name })
    case 'sanity': return t(item.change < 0 ? 'whispers.newsLost' : 'whispers.newsGained', { name, points: Math.abs(item.change) })
    case 'int_check': return t(item.passed ? 'whispers.newsIntPassed' : 'whispers.newsIntFailed', { name })
    case 'con_check': return item.passed ? t('whispers.newsConPassed', { name, rounds: item.heldRounds }) : t('whispers.newsConFailed', { name })
  }
}

/** What the players did in their phones, one at a time. A letter waits for the Keeper; a change of Sanity or a roll leaves by itself. */
export default function PhoneNews() {
  useLocale()
  const news = usePhoneNewsStore((s) => s.news)
  const dismiss = usePhoneNewsStore((s) => s.dismiss)
  const investigators = useInvestigatorsStore((s) => s.investigators)
  const [replyTo, setReplyTo] = useState<number | null>(null)
  const item = news.find(({ kind }) => kind === 'letter') ?? news.at(0)
  const passingId = item && isPassing(item) ? item.id : null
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
            ) : (
              <p className="numeric">{describe(item)}</p>
            )}
            <div className="phone-news-actions">
              <span className="numeric">{news.length > 1 && t('whispers.newsMore', { count: news.length - 1 })}</span>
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
