import { formatClock, formatDuration, LEVEL_NUMERALS, playedStretches } from '../../shared/timeline'
import type { Sitting, TimelineEvent } from '../../shared/timeline'
import { getLocale, t, tn } from '../../shared/i18n'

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
  /** Pauses and time outside Ao Vivo. */
  breaks: { from: number; to: number }[]
}

export { formatDuration }

const MINUTE_MS = 60_000

/** Where a moment is in the sitting, from 0 to 1. */
export function positionOf({ start, end }: Sitting, at: Date): number {
  const length = end.getTime() - start.getTime()
  return length > 0 ? (at.getTime() - start.getTime()) / length : 0
}

export function readRhythm(sitting: Sitting): Rhythm {
  const rhythm: Rhythm = { levels: [], losses: [], bouts: [], vacuums: 0, breaks: [] }
  let played = 0
  for (const { from, to } of playedStretches(sitting.events)) {
    const at = positionOf(sitting, from)
    if (at > played) rhythm.breaks.push({ from: played, to: at })
    played = positionOf(sitting, to)
  }
  if (sitting.end > sitting.start && played < 1) rhythm.breaks.push({ from: played, to: 1 })
  let span: LevelSpan | null = null
  let lastStart = 0
  const enter = (at: number, level: number) => {
    if (span && at > span.from) rhythm.levels.push({ ...span, to: at })
    span = { from: at, to: 1, level }
  }

  for (const event of sitting.events) {
    const at = positionOf(sitting, event.at)
    const { from, to } = event.payload
    if (event.isUndone) continue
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

/** A numeral, or several that would not fit side by side, above the curve. In px of the plot. */
export interface LevelLabel {
  x: number
  width: number
  /** Height of the curve under it. */
  level: number
  /** The level of each stretch that it names. */
  levels: number[]
  /** Whether there is room for the word "Nível". */
  hasWord: boolean
  text: string
}

/** Generous for the small text of the chart, so that two labels never touch. */
const CHAR_PX = 7.5
const LINE_PX = 13
const GAP_PX = 4
const WORD_FROM_PX = 72
const NUMERAL_FROM_PX = 24

function labelAt(center: number, levels: number[], hasWord: boolean, plotWidth: number): LevelLabel {
  const text = [3, 2, 1].flatMap((level) => {
    const times = levels.filter((value) => value === level).length
    return times === 0 ? [] : [times === 1 ? LEVEL_NUMERALS[level] : `${LEVEL_NUMERALS[level]} ×${times}`]
  }).join(' · ')
  const width = (text.length + (hasWord ? t('timeline.levelWord').length : 0)) * CHAR_PX
  const x = Math.max(0, Math.min(plotWidth - width, center - width / 2))
  return { x, width, level: Math.max(...levels), levels, hasWord, text }
}

/**
 * Where the numerals of the levels go. A short peak has its numeral centered above
 * it, and peaks too close for that share one label that counts them, so that none
 * goes without. A stretch wide enough holds its own, out of the way of the peaks
 * and of the ends of a break, whose lines would cut it.
 */
export function layoutLabels(levels: LevelSpan[], width: number, height: number, breaks: Rhythm['breaks'] = []): LevelLabel[] {
  const placed: LevelLabel[] = []
  const blocker = (label: LevelLabel) => placed.find((other) =>
    label.x < other.x + other.width + GAP_PX && other.x < label.x + label.width + GAP_PX &&
    (Math.abs(label.level - other.level) * height) / 3 < LINE_PX)
  /** A merged label is wider, and may now touch one more. */
  const merge = (label: LevelLabel) => {
    for (let other = blocker(label); other; other = blocker(label)) {
      placed.splice(placed.indexOf(other), 1)
      const middle = (Math.min(other.x, label.x) + Math.max(other.x + other.width, label.x + label.width)) / 2
      label = labelAt(middle, [...other.levels, ...label.levels], false, width)
    }
    placed.push(label)
  }
  /** The label of a stretch, as far left in it as it can be without touching another. */
  const fitIn = (from: number, to: number, level: number, hasWord: boolean): LevelLabel | null => {
    const label = labelAt(0, [level], hasWord, width)
    label.x = from * width + GAP_PX
    for (let other = blocker(label); other; other = blocker(label)) label.x = other.x + other.width + GAP_PX
    return label.x + label.width <= to * width ? label : null
  }
  const edges = breaks.flatMap(({ from, to }) => [from, to])
  const isBreak = (at: number) => breaks.some(({ from, to }) => at >= from && at < to)
  /** Whole in one part of the stretch, and in a part that was played if there is room. */
  const fit = ({ from, to, level }: LevelSpan, hasWord: boolean): LevelLabel | null => {
    const starts = [from, ...edges.filter((at) => at > from && at < to)]
    const parts = starts.map((start, i) => ({ from: start, to: starts[i + 1] ?? to }))
    for (const part of [...parts.filter((part) => !isBreak(part.from)), ...parts.filter((part) => isBreak(part.from))]) {
      const label = fitIn(part.from, part.to, level, hasWord)
      if (label) return label
    }
    return null
  }

  const roomOf = ({ from, to }: LevelSpan) => (to - from) * width
  const isPeak = (i: number) => (levels[i - 1]?.level ?? 0) < levels[i].level && (levels[i + 1]?.level ?? 0) < levels[i].level
  // The short peaks first: they cannot move
  levels.forEach((span, i) => {
    if (roomOf(span) < NUMERAL_FROM_PX && isPeak(i)) merge(labelAt(((span.from + span.to) / 2) * width, [span.level], false, width))
  })
  levels.forEach((span, i) => {
    if (roomOf(span) < NUMERAL_FROM_PX) return
    const label = (roomOf(span) >= WORD_FROM_PX ? fit(span, true) : null) ?? fit(span, false)
    if (label) placed.push(label)
    else if (isPeak(i)) merge(labelAt(((span.from + span.to) / 2) * width, [span.level], false, width))
  })
  return placed
}

/** A sitting with no length, or with sounds only, has no curve to draw. */
export const hasChart = ({ start, end }: Sitting, { levels, losses, bouts }: Rhythm) =>
  end > start && levels.length + losses.length + bouts.length > 0

/** How much of a stretch falls in the breaks. */
const overlap = ({ from, to }: LevelSpan, breaks: Rhythm['breaks']) =>
  breaks.reduce((sum, part) => sum + Math.max(0, Math.min(to, part.to) - Math.max(from, part.from)), 0)

/** The sitting in one or two sentences, only with what the events can tell. */
export function summarize({ start, end }: Sitting, { levels, losses, bouts, vacuums, breaks }: Rhythm, timeZone?: string): string {
  const length = end.getTime() - start.getTime()
  const from = formatClock(start, timeZone)
  const to = formatClock(end, timeZone)
  const lost = losses.reduce((sum, { points }) => sum + points, 0)
  const list = new Intl.ListFormat(getLocale())
  const facts = list.format([
    lost === 0 ? t('timeline.factNoSanity') : tn('timeline.factSanity', lost),
    bouts.length === 0 ? t('timeline.factNoBouts') : tn('timeline.factBouts', bouts.length),
    vacuums === 0 ? t('timeline.factNoVacuum') : tn('timeline.factVacuum', vacuums)
  ])
  const times = LEVEL_NUMERALS.flatMap((numeral, level) => {
    const share = levels.reduce((sum, span) => sum + (span.level === level ? span.to - span.from - overlap(span, breaks) : 0), 0)
    return share > 0 ? [t('timeline.levelFor', { numeral, duration: formatDuration(share * length) })] : []
  })
  const when = from === to ? from : t('timeline.fromTo', { from, to })
  const off = breaks.reduce((sum, part) => sum + part.to - part.from, 0) * length
  const lasted = Math.round(off / MINUTE_MS) > 0
    ? t('timeline.playedAndBreak', { played: formatDuration(length - off), off: formatDuration(off) })
    : formatDuration(length)
  const summary = t('timeline.summary', { when, lasted, facts })
  return times.length > 0 ? summary + t('timeline.summaryTension', { list: list.format(times) }) : summary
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
