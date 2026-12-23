import type { BoutKind } from './types/sanity.types.js'
import type { Investigation, SessionEventType, SessionLog } from './types/investigation.types.js'
import type { SanityThreshold } from './types/audio.types.js'
import { BOUT_LABELS, THRESHOLD_LABELS } from './game-labels.js'
import { parseSqliteDate } from './sqlite-date.js'

export const EVENT_GROUPS = ['sanity', 'madness', 'tension', 'sound', 'session'] as const
export type EventGroup = (typeof EVENT_GROUPS)[number]

export const EVENT_GROUP_LABELS: Record<EventGroup, string> = {
  sanity: 'Sanidade',
  madness: 'Surtos',
  tension: 'Tensão',
  sound: 'Sons',
  session: 'Sessões'
}

/** What a single event of the group is called. */
export const EVENT_KIND_LABELS: Record<EventGroup, string> = {
  sanity: 'Sanidade',
  madness: 'Surto',
  tension: 'Tensão',
  sound: 'Som',
  session: 'Sessão'
}

const GROUP_OF: Record<SessionEventType, EventGroup> = {
  sanity_change: 'sanity',
  threshold_crossed: 'sanity',
  madness_triggered: 'madness',
  mythos_level_change: 'tension',
  push_roll_start: 'tension',
  push_roll_success: 'tension',
  push_roll_fail: 'tension',
  track_played: 'sound',
  sfx_fired: 'sound',
  scene_started: 'sound',
  scene_canceled: 'sound',
  session_start: 'session',
  session_end: 'session',
  session_pause: 'session',
  session_resume: 'session',
  sanity_undone: 'sanity'
}

/** Levels of the Mythos Meter, by number. */
export const LEVEL_NUMERALS = ['', 'I', 'II', 'III']

/** A longer pause means that the group met on another day. */
const SITTING_GAP_MS = 3 * 60 * 60 * 1000

export interface TimelineEvent {
  id: number
  at: Date
  type: SessionEventType
  group: EventGroup
  text: string
  /** Empty when the event has no details, or when they cannot be read. */
  payload: Record<string, unknown>
  /** A loss that the Keeper undid, or the bout that it caused. It stays listed, and does not count. */
  isUndone: boolean
}

export interface Sitting {
  start: Date
  end: Date
  events: TimelineEvent[]
}

function readPayload(json: string | null): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(json ?? '{}')
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

const text = (value: unknown, fallback: string) => (typeof value === 'string' && value !== '' ? value : fallback)

/** Events from older versions may lack details, so each text works without them. */
function describe(type: SessionEventType, payload: Record<string, unknown>): string {
  const name = text(payload.name, 'Um investigador')
  const { from, to } = payload
  switch (type) {
    case 'sanity_change':
      return typeof from === 'number' && typeof to === 'number'
        ? `${name} ${to < from ? 'perdeu' : 'ganhou'} ${Math.abs(to - from)} de Sanidade (${from} → ${to})`
        : `A Sanidade de ${name} mudou`
    case 'threshold_crossed':
      return typeof to === 'string' && Object.hasOwn(THRESHOLD_LABELS, to)
        ? `Limite do grupo: ${THRESHOLD_LABELS[to as SanityThreshold]}`
        : 'O grupo passou de um limite de Sanidade'
    case 'madness_triggered':
      return typeof payload.kind === 'string' && Object.hasOwn(BOUT_LABELS, payload.kind)
        ? `Surto de ${name}: ${BOUT_LABELS[payload.kind as BoutKind]}${typeof payload.rounds === 'number' ? ` (rodadas: ${payload.rounds})` : ''}`
        : `Surto de ${name}`
    case 'mythos_level_change':
      if (payload.event === 'vacuum') return 'Vácuo'
      return typeof to === 'number' ? `Mythos Meter no nível ${LEVEL_NUMERALS[to] ?? to}` : 'O Mythos Meter mudou'
    case 'track_played':
      return typeof payload.playlist === 'string' && payload.playlist !== ''
        ? `Playlist ${payload.playlist}: ${text(payload.title, 'sem título')}`
        : `Loop: ${text(payload.title, 'sem título')}`
    case 'sfx_fired':
      return `Efeito: ${text(payload.title, 'sem título')}`
    case 'scene_started':
      return `Cena: ${text(payload.name, 'sem nome')}`
    case 'scene_canceled':
      return typeof payload.done === 'number' && typeof payload.total === 'number'
        ? `Cena cancelada: ${text(payload.name, 'sem nome')} (${payload.done} de ${payload.total} passos)`
        : `Cena cancelada: ${text(payload.name, 'sem nome')}`
    case 'push_roll_start':
      return 'Rolagem forçada'
    case 'push_roll_success':
      return 'Rolagem forçada: sucesso'
    case 'push_roll_fail':
      return 'Rolagem forçada: falha'
    case 'session_start':
      return 'Início do Ao Vivo'
    case 'session_end':
      return payload.interrupted === true ? 'Fim do Ao Vivo (o app fechou antes de encerrar)' : 'Fim do Ao Vivo'
    case 'session_pause':
      return 'Sessão pausada'
    case 'session_resume':
      return 'Sessão retomada'
    case 'sanity_undone':
      return typeof from === 'number' && typeof to === 'number'
        ? `Mudança de Sanidade de ${name} desfeita (${from} → ${to})`
        : `Mudança de Sanidade de ${name} desfeita`
  }
}

type Row = Pick<TimelineEvent, 'id' | 'at' | 'type' | 'payload'>

/** The time tells the losses of one investigator apart, for when the id was not known yet. */
const lossKey = (investigatorId: unknown, at: Date) => `${String(investigatorId)} ${at.getTime()}`

/** Ids of the losses that were undone, and of the bouts that went with them. */
function findUndone(rows: Row[]): Set<number> {
  const ids = new Set<number>()
  const keys = new Set<string>()
  for (const { type, payload } of rows) {
    const { undone, investigatorId } = payload
    if (type !== 'sanity_undone' || typeof undone !== 'object' || undone === null) continue
    if ('id' in undone && typeof undone.id === 'number') ids.add(undone.id)
    if ('timestamp' in undone && typeof undone.timestamp === 'string') keys.add(lossKey(investigatorId, new Date(undone.timestamp)))
  }
  return new Set(rows.flatMap(({ id, at, type, payload: { investigatorId, lossAt } }) => {
    const isUndone =
      (type === 'sanity_change' && (ids.has(id) || keys.has(lossKey(investigatorId, at)))) ||
      (type === 'madness_triggered' && typeof lossAt === 'string' && keys.has(lossKey(investigatorId, new Date(lossAt))))
    return isUndone ? [id] : []
  }))
}

/** `log` must be in order of time, as the database returns it. */
export function readTimeline(log: SessionLog[]): TimelineEvent[] {
  const rows = log.map(({ id, timestamp, event_type, payload_json }): Row =>
    ({ id, at: parseSqliteDate(timestamp), type: event_type, payload: readPayload(payload_json) }))
  const undone = findUndone(rows)
  return rows.map((row) => {
    const isUndone = undone.has(row.id)
    const text = describe(row.type, row.payload)
    return { ...row, group: GROUP_OF[row.type], text: isUndone ? `${text}, ${row.type === 'sanity_change' ? 'desfeita' : 'desfeito'}` : text, isUndone }
  })
}

export function splitSittings(events: TimelineEvent[]): Sitting[] {
  const sittings: Sitting[] = []
  for (const event of events) {
    const current = sittings.at(-1)
    if (current && event.at.getTime() - current.end.getTime() <= SITTING_GAP_MS) {
      current.events.push(event)
      current.end = event.at
    } else {
      sittings.push({ start: event.at, end: event.at, events: [event] })
    }
  }
  return sittings
}

export interface Stretch {
  from: Date
  to: Date
}

const MARKERS: SessionEventType[] = ['session_start', 'session_end', 'session_pause', 'session_resume']

/**
 * The stretches that were play: not paused, and not between the end of Ao Vivo and the next start.
 * `events` are those of one sitting, in order. Without any of these marks, everything counts.
 */
export function playedStretches(events: TimelineEvent[]): Stretch[] {
  const stretches: Stretch[] = []
  if (events.length === 0) return stretches
  const first = events.find(({ type }) => MARKERS.includes(type))
  // A sitting that begins by stopping, or never marks anything, was already being played
  let since = !first || first.type === 'session_end' || first.type === 'session_pause' ? events[0].at : null
  let last = events[0].at
  const stop = (at: Date) => {
    if (since && at > since) stretches.push({ from: since, to: at })
    since = null
  }
  for (const { type, at } of events) {
    // A start during play means that the app closed without ending: play stopped at what came before
    if (type === 'session_start') stop(last)
    if (type === 'session_start' || type === 'session_resume') since ??= at
    else if (type === 'session_end' || type === 'session_pause') stop(at)
    last = at
  }
  stop(last)
  return stretches
}

/** Whether Ao Vivo was started and never ended. */
export function isSessionOpen(events: TimelineEvent[]): boolean {
  const last = events.filter(({ type }) => MARKERS.includes(type)).at(-1)
  return last !== undefined && last.type !== 'session_end'
}

/** Time of a sitting that was not play, in milliseconds. */
export function breakLength({ start, end, events }: Sitting): number {
  return playedStretches(events).reduce((left, { from, to }) => left - (to.getTime() - from.getTime()), end.getTime() - start.getTime())
}

const MINUTE_MS = 60_000

export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / MINUTE_MS)
  if (minutes < 1) return 'menos de 1 min'
  const hours = Math.floor(minutes / 60)
  return [hours > 0 && `${hours} h`, minutes % 60 > 0 && `${minutes % 60} min`].filter(Boolean).join(' ')
}

export const formatDay = (date: Date, timeZone?: string) =>
  date.toLocaleDateString('pt-BR', { dateStyle: 'long', timeZone })
export const formatTime = (date: Date, timeZone?: string) =>
  date.toLocaleTimeString('pt-BR', { timeStyle: 'medium', timeZone })
/** Without the seconds, for axes and summaries. */
export const formatClock = (date: Date, timeZone?: string) =>
  date.toLocaleTimeString('pt-BR', { timeStyle: 'short', timeZone })

/** Titles and names come from the Keeper, and must not turn into formatting. */
const escapeMarkdown = (value: string) => value.replace(/[\\`*_[\]<>#|]/g, '\\$&').replace(/\s+/g, ' ')

export function timelineToMarkdown(title: string, events: TimelineEvent[], timeZone?: string): string {
  const sections = splitSittings(events).map((sitting) => {
    const off = breakLength(sitting)
    return [
      `## ${formatDay(sitting.start, timeZone)}`,
      '',
      ...(Math.round(off / MINUTE_MS) > 0 ? [`Intervalo (pausas e tempo fora do Ao Vivo): ${formatDuration(off)}`, ''] : []),
      ...sitting.events.map((event) => `- **${formatTime(event.at, timeZone)}** ${escapeMarkdown(event.text)}`)
    ].join('\n')
  })
  return [`# ${escapeMarkdown(title)}`, ...(sections.length > 0 ? sections : ['Nenhum evento registrado.'])].join('\n\n') + '\n'
}

export function timelineToJson(
  { title, type }: Pick<Investigation, 'title' | 'type'>,
  events: TimelineEvent[],
  exportedAt: Date
): string {
  const data = {
    investigation: { title, type },
    exportedAt: exportedAt.toISOString(),
    events: events.map(({ at, type, text, payload, isUndone }) => ({ at: at.toISOString(), type, text, payload, ...(isUndone && { undone: true }) }))
  }
  return JSON.stringify(data, null, 2) + '\n'
}
