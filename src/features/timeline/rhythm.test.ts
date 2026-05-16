import { describe, expect, it } from 'vitest'
import { readTimeline, splitSittings } from '../../shared/timeline'
import type { SessionEventType } from '../../shared/types/investigation.types'
import { closestEvent, formatDuration, hasChart, hasRoomAbove, readRhythm, summarize, timeTicks } from './rhythm'

type Row = [minute: number, type: SessionEventType, payload?: object]

function sittingOf(...rows: Row[]) {
  const log = rows.map(([minute, event_type, payload], id) => ({
    id, investigation_id: 1, event_type,
    timestamp: new Date(Date.UTC(2026, 11, 22, 20) + minute * 60_000).toISOString().slice(0, -1).replace('T', ' '),
    payload_json: payload ? JSON.stringify(payload) : null
  }))
  return splitSittings(readTimeline(log))[0]
}
const level = (from: number, to: number) => ({ from, to })

const NIGHT = sittingOf(
  [0, 'session_start'],
  [10, 'mythos_level_change', level(1, 2)],
  [15, 'mythos_level_change', { event: 'vacuum' }],
  [20, 'mythos_level_change', level(2, 3)],
  [20, 'sanity_change', { from: 60, to: 52 }],
  [25, 'sanity_change', { from: 52, to: 55 }],
  [30, 'madness_triggered', { kind: 'flee' }],
  [40, 'session_end']
)

describe('readRhythm', () => {
  it('splits the time by level and places losses, bouts and vacuums', () => {
    const rhythm = readRhythm(NIGHT)
    expect(rhythm.levels).toEqual([
      { from: 0, to: 0.25, level: 1 },
      { from: 0.25, to: 0.5, level: 2 },
      { from: 0.5, to: 1, level: 3 }
    ])
    expect(rhythm.losses.map(({ at, points }) => [at, points])).toEqual([[0.5, 8]])
    expect(rhythm.bouts.map(({ at }) => at)).toEqual([0.75])
    expect(rhythm.vacuums).toBe(1)
  })

  it('starts from the level that came before the sitting', () => {
    const { levels } = readRhythm(sittingOf([0, 'session_start'], [10, 'mythos_level_change', level(3, 1)], [20, 'session_end']))
    expect(levels.map(({ level }) => level)).toEqual([3, 1])
  })

  it('notices that the tension went back to calm when the app was opened again', () => {
    const { levels } = readRhythm(sittingOf(
      [0, 'session_start'], [10, 'mythos_level_change', level(1, 3)],
      [20, 'session_start'], [30, 'mythos_level_change', level(1, 2)], [40, 'session_end']
    ))
    expect(levels).toEqual([
      { from: 0, to: 0.25, level: 1 }, { from: 0.25, to: 0.5, level: 3 },
      { from: 0.5, to: 0.75, level: 1 }, { from: 0.75, to: 1, level: 2 }
    ])
  })

  it('does not guess a level that was never recorded', () => {
    expect(readRhythm(sittingOf([0, 'sanity_change', { from: 9, to: 1 }], [5, 'session_end'])).levels).toEqual([])
  })
})

it('has a chart only with some length and something to draw', () => {
  const check = (...rows: Row[]) => {
    const sitting = sittingOf(...rows)
    return hasChart(sitting, readRhythm(sitting))
  }
  expect(check([0, 'sfx_fired'], [9, 'sfx_fired'])).toBe(false)
  expect(check([0, 'sanity_change', { from: 9, to: 1 }])).toBe(false)
  expect(check([0, 'sanity_change', { from: 9, to: 1 }], [9, 'sfx_fired'])).toBe(true)
})

describe('summarize', () => {
  const read = (...rows: Row[]) => {
    const sitting = sittingOf(...rows)
    return summarize(sitting, readRhythm(sitting), 'America/Sao_Paulo')
  }

  it('tells the length, the losses and the time in each level', () => {
    expect(summarize(NIGHT, readRhythm(NIGHT), 'America/Sao_Paulo')).toBe(
      'De 17:00 a 17:40 (40 min): 8 pontos de Sanidade perdidos, 1 surto e 1 Vácuo. ' +
      'Tensão no nível I por 10 min, II por 10 min e III por 20 min.'
    )
  })

  it('leaves out what was not recorded', () => {
    expect(read([0, 'sfx_fired'])).toBe('17:00 (menos de 1 min): sem perda de Sanidade, sem surtos e sem Vácuo.')
    expect(read([0, 'sanity_change', { from: 9, to: 8 }], [90, 'sfx_fired']))
      .toBe('De 17:00 a 18:30 (1 h 30 min): 1 ponto de Sanidade perdido, sem surtos e sem Vácuo.')
  })

  it('writes durations', () => {
    expect([10_000, 60_000, 3_600_000, 7_560_000].map(formatDuration)).toEqual(['menos de 1 min', '1 min', '1 h', '2 h 6 min'])
  })
})

it('marks round hours between the ends', () => {
  const ticks = timeTicks(sittingOf([5, 'session_start'], [131, 'session_end']))
  expect(ticks.map(({ time }) => time.getMinutes())).toEqual([30, 0, 30])
  expect(timeTicks(sittingOf([0, 'session_start']))).toEqual([])
})

it('finds the event closest to the cursor', () => {
  const at = (position: number) => closestEvent(NIGHT, NIGHT.events, position)
  expect([0, 0.2, 0.7, 1].map((position) => at(position))).toEqual([0, 1, 6, 7])
  // Of two at the same moment, both are shown; the search may stop at either
  expect([3, 4]).toContain(at(0.5))
})

describe('hasRoomAbove', () => {
  const span = (from: number, to: number, level: number) => ({ from, to, level })

  it('gives a numeral to a short peak between lower levels', () => {
    const peak = span(0.5, 0.501, 3)
    expect(hasRoomAbove([span(0, 0.5, 1), peak, span(0.501, 1, 2)], peak)).toBe(true)
  })

  it('gives none to a short stretch beside a higher level, or below it', () => {
    const step = span(0.5, 0.501, 2)
    expect(hasRoomAbove([span(0, 0.5, 1), step, span(0.501, 1, 3)], step)).toBe(false)
    const valley = span(0.5, 0.501, 1)
    expect(hasRoomAbove([span(0, 0.5, 2), valley, span(0.501, 1, 2)], valley)).toBe(false)
  })

  it('gives none to peaks as high and too close to each other', () => {
    const at = (second: number) => [span(0, 0.5, 1), span(0.5, 0.501, 3), span(0.501, second, 1), span(second, second + 0.001, 3), span(second + 0.001, 1, 1)]
    for (const [second, expected] of [[0.51, false], [0.6, true]] as const) {
      const levels = at(second)
      expect(hasRoomAbove(levels, levels[1])).toBe(expected)
      expect(hasRoomAbove(levels, levels[3])).toBe(expected)
    }
  })
})
