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
  levels: LevelSpan[]
  losses: Loss[]
  bouts: { at: number; event: TimelineEvent }[]
  /** The largest loss, for the scale. */
  maxLoss: number
}

/** Null when a sitting has no length, no tension and no losses to draw. */
export function readRhythm({ start, end, events }: Sitting): Rhythm | null {
  const length = end.getTime() - start.getTime()
  if (length <= 0) return null
  const position = (event: TimelineEvent) => (event.at.getTime() - start.getTime()) / length

  const rhythm: Rhythm = { levels: [], losses: [], bouts: [], maxLoss: 0 }
  // The level may come from before the sitting: the first change tells which one it was
  const first = events.find(({ type, payload }) => type === 'mythos_level_change' && typeof payload.from === 'number')
  let span: LevelSpan = { from: 0, to: 1, level: first ? (first.payload.from as number) : 1 }

  for (const event of events) {
    const at = position(event)
    const { from, to } = event.payload
    if (event.type === 'mythos_level_change' && typeof to === 'number') {
      if (at > span.from) rhythm.levels.push({ ...span, to: at })
      span = { from: at, to: 1, level: to }
    } else if (event.type === 'sanity_change' && typeof from === 'number' && typeof to === 'number' && to < from) {
      rhythm.losses.push({ at, points: from - to, event })
      rhythm.maxLoss = Math.max(rhythm.maxLoss, from - to)
    } else if (event.type === 'madness_triggered') {
      rhythm.bouts.push({ at, event })
    }
  }
  if (span.from < 1) rhythm.levels.push(span)

  const isFlat = !first && rhythm.losses.length === 0 && rhythm.bouts.length === 0
  return isFlat ? null : rhythm
}
