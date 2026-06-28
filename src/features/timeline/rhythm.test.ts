import { describe, expect, it } from 'vitest'
import { readTimeline, splitSittings } from '../../shared/timeline'
import type { SessionEventType } from '../../shared/types/investigation.types'
import { closestEvent, formatDuration, hasChart, layoutLabels, readRhythm, summarize, timeTicks } from './rhythm'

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

  it('leaves out a loss that was undone, and its bout', () => {
    const timestamp = '2026-12-22T20:10:00.000Z'
    const sitting = sittingOf(
      [0, 'session_start'],
      [10, 'sanity_change', { investigatorId: 1, from: 60, to: 40 }],
      [11, 'madness_triggered', { investigatorId: 1, kind: 'flee', lossAt: timestamp }],
      [12, 'sanity_undone', { investigatorId: 1, from: 40, to: 60, undone: { id: null, timestamp, from: 60, to: 40 } }],
      [20, 'sanity_change', { investigatorId: 1, from: 60, to: 58 }],
      [40, 'session_end']
    )
    const rhythm = readRhythm(sitting)
    expect(rhythm.losses.map(({ points }) => points)).toEqual([2])
    expect(summarize(sitting, rhythm)).toContain('2 pontos de Sanidade perdidos, sem surtos')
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

describe('layoutLabels', () => {
  const span = (from: number, to: number, level: number) => ({ from, to, level })
  /** Peaks of level III at the given positions, over a calm sitting. */
  const peaksAt = (...positions: number[]) => {
    const spans = positions.flatMap((at, i) => [span(at, at + 0.001, 3), span(at + 0.001, positions[i + 1] ?? 1, 1)])
    return [span(0, positions[0], 1), ...spans]
  }
  /** Big enough that two levels never touch each other. */
  const layout = (levels: ReturnType<typeof span>[], width = 1000, height = 90) => layoutLabels(levels, width, height)
  const peaks = (labels: ReturnType<typeof layout>) => labels.filter(({ level }) => level === 3)

  it('writes the word only where it fits', () => {
    expect(layout([span(0, 0.5, 1), span(0.5, 0.55, 2), span(0.55, 1, 1)]).map(({ text, hasWord }) => [text, hasWord]))
      .toEqual([['I', true], ['II', false], ['I', true]])
  })

  it('gives each short peak its numeral, centered above it', () => {
    const labels = peaks(layout(peaksAt(0.3, 0.7)))
    expect(labels.map(({ text }) => text)).toEqual(['III', 'III'])
    expect(labels.map(({ x, width }) => Math.round(x + width / 2))).toEqual([301, 700])
  })

  it('counts, in one label, the peaks too close to have their own', () => {
    expect(peaks(layout(peaksAt(0.5, 0.505, 0.51, 0.9))).map(({ text, levels }) => [text, levels.length]))
      .toEqual([['III ×3', 3], ['III', 1]])
  })

  it('keeps every peak named, and no two labels over each other, however crowded', () => {
    const crowded = peaksAt(...Array.from({ length: 40 }, (_, i) => 0.2 + i * 0.012))
    for (const width of [300, 550, 1200]) {
      const labels = layout(crowded, width)
      expect(labels.flatMap(({ levels }) => levels).filter((level) => level === 3)).toHaveLength(40)
      for (const a of labels) {
        expect(a.x).toBeGreaterThanOrEqual(0)
        expect(a.x + a.width).toBeLessThanOrEqual(width)
        for (const b of labels) if (a !== b && a.level === b.level) expect(a.x + a.width <= b.x || b.x + b.width <= a.x).toBe(true)
      }
    }
  })

  it('joins the numerals of neighbouring heights only when the chart is too low to part them', () => {
    const levels = [span(0, 0.5, 1), span(0.5, 0.501, 2), span(0.501, 0.505, 1), span(0.505, 0.506, 3), span(0.506, 1, 1)]
    const texts = (height: number) => layoutLabels(levels, 1000, height).filter(({ level }) => level > 1).map(({ text }) => text)
    expect(texts(90).sort()).toEqual(['II', 'III'])
    expect(texts(30)).toEqual(['III · II'])
  })

  it('moves the label of a wide stretch out of the way of a peak, and never mixes them', () => {
    const levels = [span(0, 0.5, 1), span(0.5, 0.501, 2), span(0.501, 1, 1)]
    const [peak, before, after] = layoutLabels(levels, 1000, 30)
    expect([peak.text, before.text, after.text]).toEqual(['II', 'I', 'I'])
    expect(after.x).toBeGreaterThanOrEqual(peak.x + peak.width)
  })

  it('never lets the line of a break cut the label of a stretch', () => {
    const at = (breaks: { from: number; to: number }[], ...spans: ReturnType<typeof span>[]) =>
      layoutLabels(spans, 1000, 90, breaks).map(({ text, hasWord, x, width }) => ({ text, hasWord, from: x, to: x + width }))
    // "Nível I" is 52 px wide: it does not fit in the 30 px before the break
    const [moved] = at([{ from: 0.03, to: 0.2 }], span(0, 1, 1))
    expect(moved).toMatchObject({ text: 'I', hasWord: true })
    expect(moved.from).toBeGreaterThan(200)
    // With no other part played, it goes inside the break
    const [inside] = at([{ from: 0.03, to: 0.2 }], span(0, 0.2, 1), span(0.2, 1, 2))
    expect(inside.from).toBeGreaterThan(30)
    expect(inside.to).toBeLessThan(200)
    // And where there is no break in the way, nothing changes
    expect(at([{ from: 0.5, to: 0.6 }], span(0, 1, 1))).toEqual(at([], span(0, 1, 1)))
  })

  it('leaves a short step or valley without a numeral', () => {
    expect(layout([span(0, 0.5, 1), span(0.5, 0.501, 2), span(0.501, 1, 3)]).map(({ level }) => level)).toEqual([1, 3])
  })
})

describe('pauses', () => {
  const read = (...rows: Row[]) => {
    const sitting = sittingOf(...rows)
    const rhythm = readRhythm(sitting)
    return { breaks: rhythm.breaks, text: summarize(sitting, rhythm, 'America/Sao_Paulo') }
  }

  it('takes the pause out of the time of each level', () => {
    const { breaks, text } = read(
      [0, 'session_start'], [10, 'mythos_level_change', level(1, 2)],
      [20, 'session_pause'], [50, 'session_resume'], [60, 'session_end']
    )
    expect(breaks).toEqual([{ from: 20 / 60, to: 50 / 60 }])
    expect(text).toBe('De 17:00 a 18:00 (30 min de jogo e 30 min de intervalo): sem perda de Sanidade, sem surtos e sem Vácuo. ' +
      'Tensão no nível I por 10 min e II por 20 min.')
  })

  it('does not count the time between an end and the next start, paused or not', () => {
    for (const before of [[], [[30, 'session_pause']]] as Row[][]) {
      expect(read([0, 'session_start'], ...before, [30, 'session_end'], [90, 'session_start'], [100, 'session_end']).text)
        .toContain('(40 min de jogo e 1 h de intervalo)')
    }
  })

  it('stops at the last event when the app closed without ending', () => {
    expect(read([0, 'session_start'], [20, 'sfx_fired'], [80, 'session_start'], [90, 'session_end']).text)
      .toContain('(30 min de jogo e 1 h de intervalo)')
    expect(read([0, 'session_start'], [20, 'session_pause'], [80, 'session_start'], [90, 'session_end']).text)
      .toContain('(30 min de jogo e 1 h de intervalo)')
  })

  it('counts a pause left open until the end', () => {
    expect(read([0, 'session_start'], [20, 'session_pause'], [30, 'sanity_change', { from: 9, to: 8 }]).text)
      .toContain('(20 min de jogo e 10 min de intervalo)')
  })

  it('reads old sittings, without marks, as all play', () => {
    expect(read([0, 'sfx_fired'], [30, 'sfx_fired']).breaks).toEqual([])
    // Split from their start by a long silence
    expect(read([0, 'sfx_fired'], [30, 'session_end']).breaks).toEqual([])
  })
})
