import { PRACTICES } from '../../shared/types/epilogue.types'
import type { Practice } from '../../shared/types/epilogue.types'
import type { TimelineEvent } from '../../shared/timeline'

/** What the timeline remembers of one investigator since the last chapter ended. */
export interface ChapterRecord {
  lost: number
  gained: number
  bouts: number
  /** Times at death's door. */
  falls: number
  /** What was already done in this epilogue. */
  practices: Practice[]
}

const isFor = (investigatorId: number, { payload }: TimelineEvent) => payload.investigatorId === investigatorId

/** `events` in order of time. */
export function recordOf(events: readonly TimelineEvent[], investigatorId: number): ChapterRecord {
  const start = events.map(({ type }) => type).lastIndexOf('chapter_closed') + 1
  const record: ChapterRecord = { lost: 0, gained: 0, bouts: 0, falls: 0, practices: [] }
  for (const event of events.slice(start)) {
    if (!isFor(investigatorId, event) || event.isUndone) continue
    const { from, to, change, practice } = event.payload
    if (event.type === 'sanity_change' && typeof from === 'number' && typeof to === 'number') {
      if (to < from) record.lost += from - to
      else record.gained += to - from
    }
    if (event.type === 'madness_triggered') record.bouts++
    if (event.type === 'vital_change' && change === 'fell') record.falls++
    if (event.type === 'epilogue_step' && PRACTICES.includes(practice as Practice)) record.practices.push(practice as Practice)
  }
  return record
}
