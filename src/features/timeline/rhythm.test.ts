import { expect, it } from 'vitest'
import { readTimeline, splitSittings } from '../../shared/timeline'
import type { SessionEventType } from '../../shared/types/investigation.types'
import { readRhythm } from './rhythm'

function rhythmOf(rows: [minute: number, type: SessionEventType, payload?: object][]) {
  const log = rows.map(([minute, event_type, payload], id) => ({
    id, investigation_id: 1, event_type,
    timestamp: `2026-12-22 20:${String(minute).padStart(2, '0')}:00.000`,
    payload_json: payload ? JSON.stringify(payload) : null
  }))
  return readRhythm(splitSittings(readTimeline(log))[0])
}

it('splits the time by level and places losses and bouts', () => {
  const rhythm = rhythmOf([
    [0, 'session_start'],
    [10, 'mythos_level_change', { from: 1, to: 2 }],
    [15, 'mythos_level_change', { event: 'vacuum' }],
    [20, 'mythos_level_change', { from: 2, to: 3 }],
    [20, 'sanity_change', { from: 60, to: 52 }],
    [25, 'sanity_change', { from: 52, to: 55 }],
    [30, 'madness_triggered', { kind: 'flee' }],
    [40, 'session_end']
  ])!
  expect(rhythm.levels).toEqual([
    { from: 0, to: 0.25, level: 1 },
    { from: 0.25, to: 0.5, level: 2 },
    { from: 0.5, to: 1, level: 3 }
  ])
  expect(rhythm.losses.map(({ at, points }) => [at, points])).toEqual([[0.5, 8]])
  expect(rhythm.bouts.map(({ at }) => at)).toEqual([0.75])
  expect(rhythm.maxLoss).toBe(8)
})

it('starts from the level that came before the sitting', () => {
  const rhythm = rhythmOf([[0, 'session_start'], [10, 'mythos_level_change', { from: 3, to: 1 }], [20, 'session_end']])!
  expect(rhythm.levels.map(({ level }) => level)).toEqual([3, 1])
})

it('draws nothing without tension, or in a single moment', () => {
  expect(rhythmOf([[0, 'sfx_fired'], [9, 'sfx_fired']])).toBeNull()
  expect(rhythmOf([[0, 'sanity_change', { from: 9, to: 1 }]])).toBeNull()
})
