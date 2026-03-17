import type { Investigator, SessionEventType } from '../../shared/types/investigation.types'
import type { SanityThreshold } from '../../shared/types/audio.types'
import type { Tension } from '../../state/mythos-rules'

export interface RecordedEvent {
  type: SessionEventType
  payload: Record<string, unknown>
}

interface Group {
  investigators: Investigator[]
  groupSanity: number | null
  groupThreshold: SanityThreshold
}

/** What the timeline should remember of a change in the group. */
export function groupEvents(before: Group, after: Group): RecordedEvent[] {
  const events: RecordedEvent[] = []
  for (const next of after.investigators) {
    const previous = before.investigators.find(({ id }) => id === next.id)
    if (!previous || previous === next) continue
    const who = { investigatorId: next.id, name: next.character_name }

    if (previous.sanity !== next.sanity) {
      events.push({
        type: 'sanity_change',
        payload: { ...who, from: previous.sanity, to: next.sanity, groupSanity: after.groupSanity }
      })
    }
    const { phase } = next.mind
    if (phase.name === 'bout' && previous.mind.phase.name !== 'bout') {
      events.push({ type: 'madness_triggered', payload: { ...who, ...phase.bout, insanity: phase.insanity.type } })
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
