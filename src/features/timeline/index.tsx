import { useEffect, useMemo, useState } from 'react'
import { eventGroupLabel, eventKindLabel, EVENT_GROUPS, formatClock, formatDay, formatTime, readTimeline, splitSittings } from '../../shared/timeline'
import type { EventGroup, Sitting, TimelineEvent } from '../../shared/timeline'
import type { SessionLog } from '../../shared/types/investigation.types'
import type { ExportFormat } from '../../shared/types/ipc'
import { useSessionLogStore } from '../investigations/session-log.store'
import { exportTimeline } from './export-timeline'
import type { ExportNotice } from './export-timeline'
import { hasChart, readRhythm, summarize } from './rhythm'
import RhythmChart from './RhythmChart'
import { t } from '../../shared/i18n'
import { useLocale } from '../../shared/i18n/use-locale'
import './timeline.css'

/** Long campaigns have thousands of events: older ones are listed on request. */
const PAGE_SIZE = 300

/** Timeline — leitura do que aconteceu na investigação, da sessão mais nova para a mais antiga. */
export default function Timeline({ investigationId }: { investigationId: number }) {
  const locale = useLocale()
  const [log, setLog] = useState<SessionLog[] | null>(null)
  const [hasFailed, setHasFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [group, setGroup] = useState<EventGroup | 'all'>('all')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [notice, setNotice] = useState<ExportNotice | null>(null)
  const pendingCount = useSessionLogStore((s) => s.pending.length)

  useEffect(() => {
    let isCurrent = true
    const load = async () => {
      // Saving empties the queue, which runs this effect again: reading waits for that
      if (pendingCount > 0 && (await useSessionLogStore.getState().flush())) return
      const rows = await window.api.getSessionLog(investigationId)
      if (!isCurrent) return
      setLog(rows)
      setHasFailed(false)
    }
    load().catch((cause: unknown) => {
      console.error('[Timeline]', cause)
      if (isCurrent) setHasFailed(true)
    })
    return () => {
      isCurrent = false
    }
    // Something that happens while this is open is saved and read right away
  }, [investigationId, attempt, pendingCount])

  // The texts are made from the rows: another language reads them again
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const events = useMemo(() => log && readTimeline(log), [log, locale])
  const sittings = useMemo(() => splitSittings(events ?? []).reverse(), [events])

  const save = async (format: ExportFormat) => {
    setNotice(null)
    setNotice(await exportTimeline(investigationId, format))
  }

  if (hasFailed) {
    return (
      <div className="timeline">
        <p className="message is-error" role="alert">{t('timeline.readFailed')}</p>
        <button type="button" onClick={() => {
            // Back to "reading", so that a second failure is noticed too
            setHasFailed(false)
            setAttempt((n) => n + 1)
          }}>{t('common.retry')}</button>
      </div>
    )
  }
  if (events === null) return <p className="hint" role="status">{t('timeline.reading')}</p>
  if (events.length === 0) {
    return (
      <div className="empty-state">
        <h3>{t('timeline.emptyTitle')}</h3>
        <p>{t('timeline.emptyText')}</p>
      </div>
    )
  }

  const count = (value: EventGroup) => events.reduce((sum, event) => sum + Number(event.group === value), 0)
  const shown = listed(sittings, group, limit)
  const total = group === 'all' ? events.length : count(group)

  const show = (next: typeof group) => {
    setGroup(next)
    setLimit(PAGE_SIZE)
  }

  return (
    <div className="timeline">
      <div className="timeline-bar">
        <div className="segments timeline-filters" role="group" aria-label={t('timeline.show')}>
          <button type="button" data-ui-sound="small" aria-pressed={group === 'all'} onClick={() => show('all')}>
            {t('timeline.everything')} <span className="numeric">{events.length}</span>
          </button>
          {EVENT_GROUPS.map((value) => (
            <button
              key={value}
              type="button"
              data-ui-sound="small"
              aria-pressed={group === value}
              disabled={count(value) === 0}
              onClick={() => show(value)}
            >
              {eventGroupLabel(value)} <span className="numeric">{count(value)}</span>
            </button>
          ))}
        </div>
        <div className="timeline-export" role="group" aria-labelledby="timeline-export-label">
          <span id="timeline-export-label">{t('timeline.exportAll')}</span>
          <button type="button" onClick={() => void save('markdown')}>Markdown</button>
          <button type="button" onClick={() => void save('json')}>JSON</button>
        </div>
      </div>
      {notice && (
        <p className={`message is-${notice.kind}`} role={notice.kind === 'success' ? 'status' : 'alert'}>{notice.text}</p>
      )}
      {shown.map(({ sitting, matching, events }) => (
        <SittingSection
          key={`${group}-${sitting.events[0].id}`}
          sitting={sitting}
          matching={matching}
          events={events}
          eventsLabel={group === 'all' ? t('timeline.allEvents') : eventGroupLabel(group)}
        />
      ))}
      {total > limit && (
        <button type="button" className="numeric" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
          {t('timeline.showOlder', { count: total - limit })}
        </button>
      )}
    </div>
  )
}

/** The newest `limit` events of the group, by sitting. */
function listed(sittings: Sitting[], group: EventGroup | 'all', limit: number) {
  const result: { sitting: Sitting; matching: TimelineEvent[]; events: TimelineEvent[] }[] = []
  let left = limit
  for (const sitting of sittings) {
    if (left <= 0) break
    const matching = group === 'all' ? sitting.events : sitting.events.filter((event) => event.group === group)
    const events = matching.slice(-left)
    left -= events.length
    if (events.length > 0) result.push({ sitting, matching, events })
  }
  return result
}

interface SittingSectionProps {
  sitting: Sitting
  /** Every event of the filter; the table may still list only the newest. */
  matching: TimelineEvent[]
  events: TimelineEvent[]
  eventsLabel: string
}

function SittingSection({ sitting, matching, events, eventsLabel }: SittingSectionProps) {
  useLocale()
  const rhythm = useMemo(() => readRhythm(sitting), [sitting])
  const day = formatDay(sitting.start)
  return (
    <section className="sitting">
      <h3>{day}</h3>
      <p className="numeric">{summarize(sitting, rhythm)}</p>
      {hasChart(sitting, rhythm) && (
        <RhythmChart sitting={sitting} rhythm={rhythm} events={matching} eventsLabel={eventsLabel} />
      )}
      <table className="timeline-events" aria-label={t('timeline.table', { day, time: formatClock(sitting.start) })}>
        <thead>
          <tr>
            {[t('timeline.colTime'), t('timeline.colType'), t('timeline.colWhat')].map((name) => (
              <th key={name} scope="col"><span className="visually-hidden">{name}</span></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id} className={`is-${event.group} ${event.isUndone ? 'is-undone' : ''}`}>
              <td className="numeric"><time dateTime={event.at.toISOString()}>{formatTime(event.at)}</time></td>
              <td>{eventKindLabel(event.group)}</td>
              <td>{event.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
