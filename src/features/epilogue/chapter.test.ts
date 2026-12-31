import { expect, it } from 'vitest'
import { readTimeline } from '../../shared/timeline'
import type { SessionEventType } from '../../shared/types/investigation.types'
import { recordOf } from './chapter'

const at = (minute: number) => new Date(Date.UTC(2026, 11, 31, 20, minute)).toISOString()
const timeline = (...rows: [SessionEventType, object][]) => readTimeline(rows.map(([event_type, payload], i) =>
  ({ id: i + 1, investigation_id: 1, timestamp: at(i), event_type, payload_json: JSON.stringify(payload) })))

it('counts only this chapter, this investigator, and what was not undone', () => {
  const events = timeline(
    ['sanity_change', { investigatorId: 1, from: 70, to: 60 }],
    ['epilogue_step', { investigatorId: 1, practice: 'reward' }],
    ['chapter_closed', { name: 'A casa' }],
    ['sanity_change', { investigatorId: 1, from: 60, to: 55 }],
    ['madness_triggered', { investigatorId: 1, kind: 'flee', rounds: 2 }],
    ['vital_change', { investigatorId: 1, change: 'fell' }],
    ['vital_change', { investigatorId: 1, change: 'held', rounds: 1 }],
    ['sanity_change', { investigatorId: 2, from: 60, to: 10 }],
    ['sanity_change', { investigatorId: 1, from: 55, to: 50 }],
    ['sanity_undone', { investigatorId: 1, from: 50, to: 55, undone: { id: 9, timestamp: at(8), from: 55, to: 50 } }],
    ['sanity_change', { investigatorId: 1, from: 55, to: 58 }],
    ['epilogue_step', { investigatorId: 1, practice: 'self_help' }],
    ['epilogue_step', { investigatorId: 1, practice: 'dancing' }]
  )
  expect(recordOf(events, 1)).toEqual({ lost: 5, gained: 3, bouts: 1, falls: 1, practices: ['self_help'] })
  expect(recordOf(events, 3)).toEqual({ lost: 0, gained: 0, bouts: 0, falls: 0, practices: [] })
})
