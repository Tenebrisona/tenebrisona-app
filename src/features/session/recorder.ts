import { boutCause } from '../../state/loss-history'
import type { SanityLoss } from '../../state/loss-history'
import type { UndoneLoss } from '../../state/investigators.store'
import type { Investigator, SanityUndonePayload, SessionEventType } from '../../shared/types/investigation.types'
import type { SanityThreshold } from '../../shared/types/audio.types'
import type { VitalChange } from '../../shared/timeline'
import type { ChaseState } from '../../state/chase-rules'
import type { Tension } from '../../state/mythos-rules'

export interface RecordedEvent {
  type: SessionEventType
  payload: Record<string, unknown>
  /** Left out when it happened now. */
  at?: Date
}

interface Group {
  investigators: Investigator[]
  groupSanity: number | null
  groupThreshold: SanityThreshold
  losses: readonly SanityLoss[]
  lastUndone: UndoneLoss | null
}

/** What the timeline should remember of a change in the group. */
export function groupEvents(before: Group, after: Group): RecordedEvent[] {
  const events: RecordedEvent[] = []
  const undone = after.lastUndone === before.lastUndone ? null : after.lastUndone
  const newest = after.losses.at(-1)
  // Any other change to the same mind is in `later`
  const newLoss = newest?.later.length === 0 && !before.losses.includes(newest) ? newest : null
  for (const next of after.investigators) {
    const previous = before.investigators.find(({ id }) => id === next.id)
    if (!previous || previous === next) continue
    const who = { investigatorId: next.id, name: next.character_name }

    if (undone?.loss.investigatorId === next.id) {
      const { loss: { at, from, to } } = undone
      // The database gives the ids later, so the time identifies the loss
      const payload: SanityUndonePayload = { ...who, from: undone.from, to: undone.to, undone: { id: null, timestamp: at, from, to } }
      events.push({ type: 'sanity_undone', payload: { ...payload } })
      // What is left of the mind was recorded when it happened
      continue
    }
    if (previous.sanity !== next.sanity) {
      events.push({
        type: 'sanity_change',
        payload: { ...who, from: previous.sanity, to: next.sanity, groupSanity: after.groupSanity },
        ...(newLoss?.investigatorId === next.id && { at: new Date(newLoss.at) })
      })
    }
    const vitalChange = changeOfVital(previous, next)
    if (vitalChange) events.push({ type: 'vital_change', payload: { ...who, change: vitalChange, rounds: next.held_rounds } })
    const { phase } = next.mind
    const old = previous.mind.phase
    // The tabletop may put a bout in the place of another
    if (phase.name === 'bout' && (old.name !== 'bout' || old.bout.kind !== phase.bout.kind || old.bout.rounds !== phase.bout.rounds)) {
      const cause = boutCause(after.losses, next.id)
      // `lossAt` is how the timeline knows that undoing the loss undid the bout too
      events.push({ type: 'madness_triggered', payload: { ...who, ...phase.bout, insanity: phase.insanity.type, ...(cause && { lossAt: cause.at }) } })
    }
  }
  if (before.groupThreshold !== after.groupThreshold) {
    events.push({
      type: 'threshold_crossed',
      payload: { from: before.groupThreshold, to: after.groupThreshold, groupSanity: after.groupSanity }
    })
  }
  return events
}

function changeOfVital(previous: Investigator, next: Investigator): VitalChange | null {
  const isDead = next.status === 'dead'
  if (previous.vital === 'dying' && previous.status !== 'dead' && isDead) return 'died'
  if (isDead) return null
  if (previous.vital !== next.vital) return next.vital === 'dying' ? 'fell' : next.vital === 'stable' ? 'stabilized' : 'recovered'
  return next.held_rounds > previous.held_rounds ? 'held' : null
}

export function tensionEvents(before: Tension, after: Tension): RecordedEvent[] {
  const events: RecordedEvent[] = []
  if (before.level !== after.level) {
    events.push({ type: 'mythos_level_change', payload: { from: before.level, to: after.level } })
  }
  if (!before.isVacuum && after.isVacuum) {
    events.push({ type: 'mythos_level_change', payload: { event: 'vacuum' } })
  }
  if (!before.isPushing && after.isPushing) events.push({ type: 'push_roll_start', payload: {} })
  if (before.isPushing && !after.isPushing && after.lastPush) {
    events.push({ type: after.lastPush === 'success' ? 'push_roll_success' : 'push_roll_fail', payload: {} })
  }
  return events
}

/** One that was called off leaves only its start. */
export function chaseEvents(before: ChaseState, after: ChaseState): RecordedEvent[] {
  const { role, style, distance } = after
  if (!before.isActive && after.isActive) return [{ type: 'chase_started', payload: { role, style, distance } }]
  if (before.happenings === after.happenings) return []
  switch (after.lastEvent) {
    case 'obstacle_failed':
    case 'obstacle_cleared':
      return [{ type: 'chase_obstacle', payload: { result: after.lastEvent === 'obstacle_failed' ? 'failed' : 'cleared', from: before.distance, distance } }]
    case 'escaped':
    case 'caught':
      return [{ type: after.lastEvent === 'escaped' ? 'chase_escaped' : 'chase_caught', payload: { role, style, rounds: before.round } }]
    case null:
      return []
  }
}
