import { useEffect, useMemo, useState } from 'react'
import { EVENT_GROUP_LABELS, EVENT_GROUPS, formatDay, formatTime, readTimeline, splitSittings } from '../../shared/timeline'
import type { EventGroup, Sitting, TimelineEvent } from '../../shared/timeline'
import type { ExportFormat } from '../../shared/types/ipc'
import { useSessionLogStore } from '../investigations/session-log.store'
import { readRhythm } from './rhythm'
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
  const [notice, setNotice] = useState<{ isError: boolean; text: string } | null>(null)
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
    try {
      await useSessionLogStore.getState().flush()
      const path = await window.api.exportSession(investigationId, format)
      if (path) setNotice({ isError: false, text: `Salvo em ${path}` })
    } catch (cause) {
      console.error('[Timeline]', cause)
      setNotice({ isError: true, text: 'Não foi possível salvar o arquivo. Tente em outra pasta.' })
    }
  }

  if (hasFailed) {
    return (
      <div className="timeline">
        <p className="session-error" role="alert">Não foi possível ler a linha do tempo no banco de dados.</p>
        <button type="button" onClick={() => setAttempt((n) => n + 1)}>Tentar de novo</button>
      </div>
    )
  }
  if (events === null) return <p className="session-hint" role="status">Lendo a linha do tempo…</p>
  if (events.length === 0) {
    return (
      <p className="session-hint">
        Nada aconteceu ainda. Sons, mudanças de Sanidade, surtos e níveis de tensão aparecem aqui com o horário.
      </p>
    )
  }

  const count = (value: EventGroup) => events.reduce((sum, event) => sum + Number(event.group === value), 0)
  const shown = listed(sittings, group, limit)
  const total = group === 'all' ? events.length : count(group)

  return (
    <div className="timeline">
      <div className="timeline-bar">
        <div className="timeline-filters" role="group" aria-label="Mostrar eventos de">
          <button type="button" aria-pressed={group === 'all'} onClick={() => setGroup('all')}>Tudo</button>
          {EVENT_GROUPS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={group === value}
              disabled={count(value) === 0}
              onClick={() => setGroup(value)}
            >
              {EVENT_GROUP_LABELS[value]}
            </button>
          ))}
        </div>
        <div className="timeline-export" role="group" aria-label="Exportar tudo">
          <button type="button" onClick={() => void save('markdown')}>Exportar Markdown</button>
          <button type="button" onClick={() => void save('json')}>Exportar JSON</button>
        </div>
      </div>
      {notice && (
        <p className={notice.isError ? 'session-error' : 'session-hint'} role={notice.isError ? 'alert' : 'status'}>{notice.text}</p>
      )}
      {shown.map(({ sitting, events }) => (
        <SittingSection key={sitting.events[0].id} sitting={sitting} events={events} />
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
  const result: { sitting: Sitting; events: TimelineEvent[] }[] = []
  let left = limit
  for (const sitting of sittings) {
    if (left <= 0) break
    const matching = group === 'all' ? sitting.events : sitting.events.filter((event) => event.group === group)
    const events = matching.slice(-left)
    left -= events.length
    if (events.length > 0) result.push({ sitting, events })
  }
  return result
}

function SittingSection({ sitting, events }: { sitting: Sitting; events: TimelineEvent[] }) {
  const rhythm = useMemo(() => readRhythm(sitting), [sitting])
  return (
    <section className="sitting">
      <h3>{formatDay(sitting.start)}</h3>
      {rhythm && <RhythmChart sitting={sitting} rhythm={rhythm} />}
      <ol className="timeline-events">
        {events.map((event) => (
          <li key={event.id} className={`is-${event.group}`}>
            <time dateTime={event.at.toISOString()}>{formatTime(event.at)}</time>
            <span>{event.text}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
