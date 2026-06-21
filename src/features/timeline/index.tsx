import { useEffect, useMemo, useState } from 'react'
import { EVENT_GROUP_LABELS, EVENT_KIND_LABELS, EVENT_GROUPS, formatClock, formatDay, formatTime, readTimeline, splitSittings } from '../../shared/timeline'
import type { EventGroup, Sitting, TimelineEvent } from '../../shared/timeline'
import type { ExportFormat } from '../../shared/types/ipc'
import { useSessionLogStore } from '../investigations/session-log.store'
import { exportTimeline } from './export-timeline'
import type { ExportNotice } from './export-timeline'
import { hasChart, readRhythm, summarize } from './rhythm'
import RhythmChart from './RhythmChart'
import './timeline.css'

/** Long campaigns have thousands of events: older ones are listed on request. */
const PAGE_SIZE = 300

/** Timeline — leitura do que aconteceu na investigação, da sessão mais nova para a mais antiga. */
export default function Timeline({ investigationId }: { investigationId: number }) {
  const [events, setEvents] = useState<TimelineEvent[] | null>(null)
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
      const log = await window.api.getSessionLog(investigationId)
      if (!isCurrent) return
      setEvents(readTimeline(log))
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

  const sittings = useMemo(() => splitSittings(events ?? []).reverse(), [events])

  const save = async (format: ExportFormat) => {
    setNotice(null)
    setNotice(await exportTimeline(investigationId, format))
  }

  if (hasFailed) {
    return (
      <div className="timeline">
        <p className="message is-error" role="alert">Não foi possível ler a linha do tempo no banco de dados.</p>
        <button type="button" onClick={() => {
            // Back to "reading", so that a second failure is noticed too
            setHasFailed(false)
            setAttempt((n) => n + 1)
          }}>Tentar de novo</button>
      </div>
    )
  }
  if (events === null) return <p className="hint" role="status">Lendo a linha do tempo…</p>
  if (events.length === 0) {
    return (
      <div className="empty-state">
        <h3>Nada registrado ainda</h3>
        <p>
          Passe para o Ao Vivo quando a sessão começar. Sons, perdas de Sanidade, surtos e mudanças de tensão aparecem
          aqui, com o horário de cada um.
        </p>
      </div>
    )
  }

  const count = (value: EventGroup) => events.reduce((sum, event) => sum + Number(event.group === value), 0)
  const shown = listed(sittings, group, limit)
  const total = group === 'all' ? events.length : count(group)

  return (
    <div className="timeline">
      <div className="timeline-bar">
        <div className="segments timeline-filters" role="group" aria-label="Mostrar eventos de">
          <button type="button" aria-pressed={group === 'all'} onClick={() => setGroup('all')}>
            Tudo <span className="numeric">{events.length}</span>
          </button>
          {EVENT_GROUPS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={group === value}
              disabled={count(value) === 0}
              onClick={() => setGroup(value)}
            >
              {EVENT_GROUP_LABELS[value]} <span className="numeric">{count(value)}</span>
            </button>
          ))}
        </div>
        <div className="timeline-export" role="group" aria-labelledby="timeline-export-label">
          <span id="timeline-export-label">Exportar tudo</span>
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
          eventsLabel={group === 'all' ? 'Todos os eventos' : EVENT_GROUP_LABELS[group]}
        />
      ))}
      {total > limit && (
        <button type="button" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
          Mostrar mais antigos ({total - limit})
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
  const rhythm = useMemo(() => readRhythm(sitting), [sitting])
  const day = formatDay(sitting.start)
  return (
    <section className="sitting">
      <h3>{day}</h3>
      <p className="numeric">{summarize(sitting, rhythm)}</p>
      {hasChart(sitting, rhythm) && (
        <RhythmChart sitting={sitting} rhythm={rhythm} events={matching} eventsLabel={eventsLabel} />
      )}
      <table className="timeline-events" aria-label={`Eventos de ${day}, ${formatClock(sitting.start)}`}>
        <thead>
          <tr>
            {['Hora', 'Tipo', 'O que aconteceu'].map((name) => (
              <th key={name} scope="col"><span className="visually-hidden">{name}</span></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id} className={`is-${event.group} ${event.isUndone ? 'is-undone' : ''}`}>
              <td className="numeric"><time dateTime={event.at.toISOString()}>{formatTime(event.at)}</time></td>
              <td>{EVENT_KIND_LABELS[event.group]}</td>
              <td>{event.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
