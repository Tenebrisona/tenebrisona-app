import { PRACTICES } from './types/epilogue.types.js'
import type { Practice } from './types/epilogue.types.js'
import { BOUT_KINDS } from './types/sanity.types.js'
import type { BoutKind } from './types/sanity.types.js'
import { CHASE_ROLES, CHASE_STYLES } from './types/chase.types.js'
import type { ChaseRole, ChaseStyle } from './types/chase.types.js'
import type { Investigation, SessionEventType, SessionLog } from './types/investigation.types.js'
import type { SanityThreshold } from './types/audio.types.js'
import { boutLabel, thresholdLabel } from './game-labels.js'
import { formatDate, t } from './i18n/index.js'
import { parseSqliteDate } from './sqlite-date.js'

export const EVENT_GROUPS = ['sanity', 'madness', 'tension', 'sound', 'session'] as const
export type EventGroup = (typeof EVENT_GROUPS)[number]

export const eventGroupLabel = (group: EventGroup): string => t(`timeline.group_${group}`)

/** What a single event of the group is called. */
export const eventKindLabel = (group: EventGroup): string => t(`timeline.kind_${group}`)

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
  continuous_scene_started: 'sound',
  continuous_scene_stopped: 'sound',
  continuous_scene_sting: 'sound',
  session_start: 'session',
  session_end: 'session',
  session_pause: 'session',
  session_resume: 'session',
  sanity_undone: 'sanity',
  whisper_sent: 'madness',
  chase_started: 'tension',
  chase_obstacle: 'tension',
  chase_escaped: 'tension',
  chase_caught: 'tension',
  note_jotted: 'session',
  letter_sent: 'session',
  letter_received: 'session',
  vital_change: 'session',
  epilogue_step: 'session',
  chapter_closed: 'session'
}

const SANITY_THRESHOLDS: SanityThreshold[] = ['normal', 'stressed', 'broken', 'abyss']

/** What the timeline tells of who was dying. */
export const VITAL_CHANGES = ['fell', 'held', 'died', 'stabilized', 'recovered'] as const
export type VitalChange = (typeof VITAL_CHANGES)[number]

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
  const name = text(payload.name, t('timeline.someone'))
  const { from, to } = payload
  const title = () => text(payload.title, t('timeline.untitled'))
  const sceneName = () => text(payload.name, t('timeline.unnamed'))
  switch (type) {
    case 'sanity_change':
      return typeof from === 'number' && typeof to === 'number'
        ? t(to < from ? 'timeline.sanityLost' : 'timeline.sanityGained', { name, points: Math.abs(to - from), from, to })
        : t('timeline.sanityChanged', { name })
    case 'threshold_crossed':
      return typeof to === 'string' && SANITY_THRESHOLDS.includes(to as SanityThreshold)
        ? t('timeline.threshold', { threshold: thresholdLabel(to as SanityThreshold) })
        : t('timeline.thresholdUnknown')
    case 'madness_triggered': {
      const { kind, rounds } = payload
      if (!BOUT_KINDS.includes(kind as BoutKind)) return t('timeline.bout', { name })
      const bout = boutLabel(kind as BoutKind)
      return typeof rounds === 'number'
        ? t('timeline.boutKindRounds', { name, bout, rounds })
        : t('timeline.boutKind', { name, bout })
    }
    case 'mythos_level_change':
      if (payload.event === 'vacuum') return t('timeline.vacuum')
      return typeof to === 'number' ? t('timeline.level', { level: LEVEL_NUMERALS[to] ?? to }) : t('timeline.meterChanged')
    case 'track_played':
      return typeof payload.playlist === 'string' && payload.playlist !== ''
        ? t('timeline.playlistTrack', { playlist: payload.playlist, title: title() })
        : t('timeline.loop', { title: title() })
    case 'sfx_fired':
      return t('timeline.effect', { title: title() })
    case 'scene_started':
      return t('timeline.scene', { name: sceneName() })
    case 'scene_canceled':
      return typeof payload.done === 'number' && typeof payload.total === 'number'
        ? t('timeline.sceneCanceledAt', { name: sceneName(), done: payload.done, total: payload.total })
        : t('timeline.sceneCanceled', { name: sceneName() })
    case 'continuous_scene_started':
      return t('timeline.atmosphere', { name: sceneName() })
    case 'continuous_scene_stopped':
      return t('timeline.atmosphereStopped', { name: sceneName() })
    case 'continuous_scene_sting':
      return t('timeline.sting', { name: sceneName(), title: title() })
    case 'push_roll_start':
      return t('timeline.pushStart')
    case 'push_roll_success':
      return t('timeline.pushSuccess')
    case 'push_roll_fail':
      return t('timeline.pushFail')
    case 'session_start':
      return t('timeline.liveStart')
    case 'session_end':
      return t(payload.interrupted === true ? 'timeline.liveInterrupted' : 'timeline.liveEnd')
    case 'session_pause':
      return t('timeline.paused')
    case 'session_resume':
      return t('timeline.resumed')
    case 'sanity_undone':
      return typeof from === 'number' && typeof to === 'number'
        ? t('timeline.changeUndoneFromTo', { name, from, to })
        : t('timeline.changeUndone', { name })
    case 'whisper_sent':
      return typeof payload.title === 'string' && payload.title !== ''
        ? t('timeline.whisperSound', { name, title: payload.title })
        : t('timeline.whisper', { name })
    case 'chase_started': {
      const { role, style } = payload
      return CHASE_ROLES.includes(role as ChaseRole) && CHASE_STYLES.includes(style as ChaseStyle)
        ? t('timeline.chaseStartedAs', { role: t(`chase.role_${role as ChaseRole}`), style: t(`chase.style_${style as ChaseStyle}`) })
        : t('timeline.chaseStarted')
    }
    case 'chase_obstacle': {
      const { result, distance } = payload
      const what = t(result === 'cleared' ? 'timeline.chaseCleared' : 'timeline.chaseFailed')
      return typeof distance === 'number' ? t('timeline.chaseAt', { what, distance }) : what
    }
    case 'chase_escaped':
      return t(payload.role === 'pursue' ? 'timeline.chasePreyEscaped' : 'timeline.chaseEscaped')
    case 'chase_caught':
      return t(payload.role === 'pursue' ? 'timeline.chasePreyCaught' : 'timeline.chaseCaught')
    case 'note_jotted':
      return typeof payload.text === 'string' && payload.text !== '' ? t('timeline.noteText', { text: payload.text }) : t('timeline.note')
    case 'letter_sent':
      return t('timeline.letterSent', { name, text: text(payload.text, '') })
    case 'letter_received':
      return t('timeline.letterReceived', { name, text: text(payload.text, '') })
    case 'vital_change': {
      const { change, rounds } = payload
      return t(`timeline.vital_${VITAL_CHANGES.includes(change as VitalChange) ? (change as VitalChange) : 'fell'}`, { name, rounds: typeof rounds === 'number' ? rounds : 1 })
    }
    case 'epilogue_step': {
      const practice = PRACTICES.includes(payload.practice as Practice) ? t(`epilogue.practice_${payload.practice as Practice}`) : t('timeline.epilogueUnknown')
      const key = payload.isCured === true ? 'timeline.epilogueCured' : payload.hasLostConnection === true ? 'timeline.epilogueConnection' : 'timeline.epilogueStep'
      return t(key, { name, practice: practice.toLocaleLowerCase() })
    }
    case 'chapter_closed':
      return typeof payload.name === 'string' && payload.name !== '' ? t('timeline.chapterClosedNamed', { name: payload.name }) : t('timeline.chapterClosed')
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
    const undoneText = () => t(row.type === 'sanity_change' ? 'timeline.undoneChange' : 'timeline.undoneBout', { text })
    return { ...row, group: GROUP_OF[row.type], text: isUndone ? undoneText() : text, isUndone }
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
  if (minutes < 1) return t('timeline.underMinute')
  const hours = Math.floor(minutes / 60)
  return [hours > 0 && `${hours} h`, minutes % 60 > 0 && `${minutes % 60} min`].filter(Boolean).join(' ')
}

export const formatDay = (date: Date, timeZone?: string) => formatDate(date, { dateStyle: 'long', timeZone })
export const formatTime = (date: Date, timeZone?: string) => formatDate(date, { timeStyle: 'medium', timeZone })
/** Without the seconds, for axes and summaries. */
export const formatClock = (date: Date, timeZone?: string) => formatDate(date, { timeStyle: 'short', timeZone })

/** Titles and names come from the Keeper, and must not turn into formatting. */
const escapeMarkdown = (value: string) => value.replace(/[\\`*_[\]<>#|]/g, '\\$&').replace(/\s+/g, ' ')

export function timelineToMarkdown(title: string, events: TimelineEvent[], timeZone?: string): string {
  const sections = splitSittings(events).map((sitting) => {
    const off = breakLength(sitting)
    return [
      `## ${formatDay(sitting.start, timeZone)}`,
      '',
      ...(Math.round(off / MINUTE_MS) > 0 ? [t('timeline.breakLine', { duration: formatDuration(off) }), ''] : []),
      ...sitting.events.map((event) => `- **${formatTime(event.at, timeZone)}** ${escapeMarkdown(event.text)}`)
    ].join('\n')
  })
  return [`# ${escapeMarkdown(title)}`, ...(sections.length > 0 ? sections : [t('timeline.noEvents')])].join('\n\n') + '\n'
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
