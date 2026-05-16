import { formatClock, LEVEL_NUMERALS } from '../../shared/timeline'
import type { Sitting, TimelineEvent } from '../../shared/timeline'

/** A stretch of time with the same level. Positions go from 0 to 1. */
export interface LevelSpan {
  from: number
  to: number
  level: number
}

export interface Loss {
  at: number
  points: number
  event: TimelineEvent
}

export interface Rhythm {
  /** Empty when no change of level was recorded: the level of that time is not known. */
  levels: LevelSpan[]
  losses: Loss[]
  bouts: { at: number; event: TimelineEvent }[]
  vacuums: number
}

const MINUTE_MS = 60_000

/** Where a moment is in the sitting, from 0 to 1. */
export function positionOf({ start, end }: Sitting, at: Date): number {
  const length = end.getTime() - start.getTime()
  return length > 0 ? (at.getTime() - start.getTime()) / length : 0
}

export function readRhythm(sitting: Sitting): Rhythm {
  const rhythm: Rhythm = { levels: [], losses: [], bouts: [], vacuums: 0 }
  let span: LevelSpan | null = null
  let lastStart = 0
  const enter = (at: number, level: number) => {
    if (span && at > span.from) rhythm.levels.push({ ...span, to: at })
    span = { from: at, to: 1, level }
  }

  for (const event of sitting.events) {
    const at = positionOf(sitting, event.at)
    const { from, to } = event.payload
    if (event.type === 'session_start') lastStart = at
    else if (event.type === 'mythos_level_change' && typeof from === 'number' && typeof to === 'number') {
      const known = span as LevelSpan | null
      // The first change tells the level that came before the sitting
      if (!known) enter(0, from)
      // Opening the app again calms the tension and records nothing
      else if (known.level !== from) enter(Math.max(lastStart, known.from), from)
      enter(at, to)
    } else if (event.type === 'mythos_level_change' && event.payload.event === 'vacuum') rhythm.vacuums++
    else if (event.type === 'sanity_change' && typeof from === 'number' && typeof to === 'number' && to < from) {
      rhythm.losses.push({ at, points: from - to, event })
    } else if (event.type === 'madness_triggered') rhythm.bouts.push({ at, event })
  }
  const last = span as LevelSpan | null
  if (last && last.from < 1) rhythm.levels.push(last)
  return rhythm
}

/** What a numeral takes to each side, with some air, in the narrowest chart. */
const NUMERAL_REACH = 0.025

/**
 * Whether the numeral of a level fits above it, centered, even if the stretch is
 * narrower than the text: nothing as high may be close enough to touch it.
 */
export const hasRoomAbove = (levels: LevelSpan[], span: LevelSpan): boolean => {
  const center = (span.from + span.to) / 2
  return !levels.some((other) =>
    other !== span && other.level >= span.level && other.to > center - NUMERAL_REACH && other.from < center + NUMERAL_REACH)
}

/** A sitting with no length, or with sounds only, has no curve to draw. */
export const hasChart = ({ start, end }: Sitting, { levels, losses, bouts }: Rhythm) =>
  end > start && levels.length + losses.length + bouts.length > 0

export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / MINUTE_MS)
  if (minutes < 1) return 'menos de 1 min'
  const hours = Math.floor(minutes / 60)
  return [hours > 0 && `${hours} h`, minutes % 60 > 0 && `${minutes % 60} min`].filter(Boolean).join(' ')
}

const list = new Intl.ListFormat('pt-BR')
const count = (value: number, none: string, one: string, many: string) =>
  value === 0 ? none : `${value} ${value === 1 ? one : many}`

/** The sitting in one or two sentences, only with what the events can tell. */
export function summarize({ start, end }: Sitting, { levels, losses, bouts, vacuums }: Rhythm, timeZone?: string): string {
  const length = end.getTime() - start.getTime()
  const from = formatClock(start, timeZone)
  const to = formatClock(end, timeZone)
  const lost = losses.reduce((sum, { points }) => sum + points, 0)
  const facts = list.format([
    count(lost, 'sem perda de Sanidade', 'ponto de Sanidade perdido', 'pontos de Sanidade perdidos'),
    count(bouts.length, 'sem surtos', 'surto', 'surtos'),
    count(vacuums, 'sem Vácuo', 'Vácuo', 'Vácuos')
  ])
  const times = LEVEL_NUMERALS.flatMap((numeral, level) => {
    const share = levels.reduce((sum, span) => sum + (span.level === level ? span.to - span.from : 0), 0)
    return share > 0 ? [`${numeral} por ${formatDuration(share * length)}`] : []
  })
  const when = from === to ? from : `De ${from} a ${to}`
  return `${when} (${formatDuration(length)}): ${facts}.${times.length > 0 ? ` Tensão no nível ${list.format(times)}.` : ''}`
}

const TICK_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440]

/** Up to four round hours inside the sitting, away from its ends, which have their own labels. */
export function timeTicks(sitting: Sitting): { at: number; time: Date }[] {
  const start = sitting.start.getTime()
  const length = sitting.end.getTime() - start
  const step = (TICK_STEPS.find((minutes) => length / (minutes * MINUTE_MS) <= 5) ?? Infinity) * MINUTE_MS
  if (length <= 0 || step === Infinity) return []
  // Round in the local time, which may be half an hour away from UTC
  const offset = sitting.start.getTimezoneOffset() * MINUTE_MS
  const ticks: { at: number; time: Date }[] = []
  for (let time = Math.ceil((start - offset) / step) * step + offset; time < start + length; time += step) {
    const at = (time - start) / length
    if (at > 0.1 && at < 0.9) ticks.push({ at, time: new Date(time) })
  }
  return ticks
}

/** Index of the event closest to a position. `events` is in order of time, and has at least one. */
export function closestEvent(sitting: Sitting, events: TimelineEvent[], position: number): number {
  let low = 0
  let high = events.length - 1
  while (low < high) {
    const middle = (low + high) >> 1
    if (positionOf(sitting, events[middle].at) < position) low = middle + 1
    else high = middle
  }
  const distance = (index: number) => Math.abs(positionOf(sitting, events[index].at) - position)
  return low > 0 && distance(low - 1) <= distance(low) ? low - 1 : low
}
