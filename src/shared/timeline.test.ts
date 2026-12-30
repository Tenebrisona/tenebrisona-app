import { describe, expect, it } from 'vitest'
import type { SessionEventType, SessionLog } from './types/investigation.types'
import { SESSION_EVENT_TYPES } from './types/investigation.types'
import { formatClock, formatTime, isSessionOpen, playedStretches, readTimeline, splitSittings, timelineToJson, timelineToMarkdown } from './timeline'

let id = 0
const row = (event_type: SessionEventType, payload: object | string | null = null, timestamp = '2026-12-22 20:00:00.250'): SessionLog => ({
  id: ++id,
  investigation_id: 1,
  timestamp,
  event_type,
  payload_json: payload === null || typeof payload === 'string' ? payload : JSON.stringify(payload)
})
const textOf = (...args: Parameters<typeof row>) => readTimeline([row(...args)])[0].text

describe('readTimeline', () => {
  it('describes what happened', () => {
    expect(textOf('sanity_change', { name: 'Harvey', from: 80, to: 70 })).toBe('Harvey perdeu 10 de Sanidade (80 → 70)')
    expect(textOf('sanity_change', { name: 'Harvey', from: 70, to: 73 })).toBe('Harvey ganhou 3 de Sanidade (70 → 73)')
    expect(textOf('threshold_crossed', { to: 'abyss' })).toBe('Limite do grupo: no abismo')
    expect(textOf('madness_triggered', { name: 'Harvey', kind: 'paranoia', rounds: 3 })).toBe('Surto de Harvey: Paranoia (rodadas: 3)')
    expect(textOf('mythos_level_change', { from: 1, to: 3 })).toBe('Mythos Meter no nível III')
    expect(textOf('mythos_level_change', { event: 'vacuum' })).toBe('Vácuo')
    expect(textOf('sfx_fired', { title: 'Sino' })).toBe('Efeito: Sino')
    expect(textOf('scene_started', { name: 'A porta' })).toBe('Cena: A porta')
    expect(textOf('scene_canceled', { name: 'A porta', done: 2, total: 5 })).toBe('Cena cancelada: A porta (2 de 5 passos)')
    expect(textOf('scene_canceled')).toBe('Cena cancelada: sem nome')
    expect(textOf('session_pause')).toBe('Sessão pausada')
    expect(textOf('session_resume')).toBe('Sessão retomada')
    expect(textOf('note_jotted', { text: 'Irene atirou no espelho' })).toBe('Anotado: “Irene atirou no espelho”')
    expect(textOf('note_jotted', { text: '' })).toBe('Anotação rápida')
    const undone = { id: 3, timestamp: '2026-12-22T20:00:00.250Z', from: 80, to: 70 }
    expect(textOf('sanity_undone', { investigatorId: 1, name: 'Harvey', from: 70, to: 80, undone }))
      .toBe('Mudança de Sanidade de Harvey desfeita (70 → 80)')
    expect(textOf('track_played', { title: 'Chuva' })).toBe('Loop: Chuva')
    expect(textOf('track_played', { title: 'Chuva', playlist: 'Noite' })).toBe('Playlist Noite: Chuva')
  })

  it('has a text for every event, even without readable details', () => {
    for (const type of SESSION_EVENT_TYPES) {
      for (const payload of [null, '{broken', '[]', '"x"', 'null', { kind: 'toString', to: 'constructor', title: 5 }]) {
        expect(textOf(type, payload)).not.toMatch(/undefined|null|NaN|function|\[object/)
      }
    }
  })

  it('reads the time as UTC, with milliseconds', () => {
    expect(readTimeline([row('sfx_fired')])[0].at.toISOString()).toBe('2026-12-22T20:00:00.250Z')
  })
})

it('writes the time of the place, with seconds only where they matter', () => {
  const { at } = readTimeline([row('sfx_fired', null, '2026-12-23 01:05:09.000')])[0]
  expect(formatTime(at, 'America/Sao_Paulo')).toBe('22:05:09')
  expect(formatClock(at, 'America/Sao_Paulo')).toBe('22:05')
})

it('puts a pause with the sessions, and an undone change with Sanity', () => {
  const events = readTimeline([row('session_pause'), row('session_resume'), row('sanity_undone')])
  expect(events.map(({ group }) => group)).toEqual(['session', 'session', 'sanity'])
})

it('puts a quick note with the sessions, without counting it as play', () => {
  const events = readTimeline([
    row('session_start', null, '2026-12-22 20:00:00.000'),
    row('session_pause', null, '2026-12-22 20:10:00.000'),
    row('note_jotted', { text: 'A *cripta*' }, '2026-12-22 20:15:00.000'),
    row('session_end', null, '2026-12-22 20:20:00.000')
  ])
  expect(events[2].group).toBe('session')
  const minutes = playedStretches(events).map(({ from, to }) => (to.getTime() - from.getTime()) / 60_000)
  expect(minutes).toEqual([10])
  expect(isSessionOpen(events)).toBe(false)
  expect(isSessionOpen(events.slice(2, 3))).toBe(false)
  expect(timelineToMarkdown('A', events, 'America/Sao_Paulo')).toContain('- **17:15:00** Anotado: “A \\*cripta\\*”')
})

describe('an undone loss', () => {
  const at = '2026-12-22T20:00:00.250Z'
  const loss = { investigatorId: 1, name: 'Harvey', from: 80, to: 70 }
  const undone = (id: number | null, investigatorId = 1) =>
    row('sanity_undone', { investigatorId, name: 'Harvey', from: 70, to: 80, undone: { id, timestamp: at, from: 80, to: 70 } }, '2026-12-22 20:05:00.000')
  const marked = (...rows: SessionLog[]) => readTimeline(rows).map(({ isUndone }) => isUndone)

  it('is found by its time and its investigator, with the bout that it caused', () => {
    const bout = { investigatorId: 1, name: 'Harvey', kind: 'flee' }
    const events = readTimeline([
      row('sanity_change', loss),
      row('sanity_change', { ...loss, investigatorId: 2 }),
      row('sanity_change', loss, '2026-12-22 20:00:00.251'),
      row('madness_triggered', { ...bout, lossAt: at }),
      row('madness_triggered', bout),
      undone(null)
    ])
    expect(events.map(({ isUndone }) => isUndone)).toEqual([true, false, false, true, false, false])
    expect(events[0].text).toBe('Harvey perdeu 10 de Sanidade (80 → 70), desfeita')
    expect(events[3].text).toBe('Surto de Harvey: Fuga em pânico, desfeito')
  })

  it('is found by its id', () => {
    const first = row('sanity_change', loss, '2026-12-22 19:00:00.000')
    expect(marked(first, undone(first.id))).toEqual([true, false])
  })

  it('needs readable details', () => {
    expect(marked(row('sanity_change'), row('sanity_undone'), row('sanity_undone', { undone: 'x' }), row('sanity_undone', { undone: { timestamp: 5 } })))
      .toEqual([false, false, false, false])
  })

  it('stays in both exports, marked', () => {
    const events = readTimeline([row('sanity_change', loss), undone(null)])
    const markdown = timelineToMarkdown('A', events, 'America/Sao_Paulo')
    expect(markdown).toContain('Harvey perdeu 10 de Sanidade (80 → 70), desfeita\n')
    expect(markdown).toContain('Mudança de Sanidade de Harvey desfeita (70 → 80)')
    const json = JSON.parse(timelineToJson({ title: 'A', type: 'oneshot' }, events, new Date(0))) as { events: object[] }
    expect(json.events[0]).toMatchObject({ type: 'sanity_change', undone: true })
    expect(json.events[1]).not.toHaveProperty('undone')
  })
})

it('starts another sitting only after a long pause', () => {
  const events = readTimeline([
    row('sfx_fired', null, '2026-12-22 23:00:00.000'),
    row('sfx_fired', null, '2026-12-23 01:59:00.000'),
    row('sfx_fired', null, '2026-12-29 20:00:00.000')
  ])
  expect(splitSittings(events).map((sitting) => sitting.events.length)).toEqual([2, 1])
  expect(splitSittings([])).toEqual([])
})

it('knows an Ao Vivo that never ended', () => {
  const open = (...types: SessionEventType[]) => isSessionOpen(readTimeline(types.map((type) => row(type))))
  expect(open()).toBe(false)
  expect(open('sfx_fired')).toBe(false)
  expect(open('session_start', 'session_end', 'sfx_fired')).toBe(false)
  expect(open('session_start', 'sfx_fired')).toBe(true)
  expect(open('session_start', 'session_pause')).toBe(true)
  expect(textOf('session_end', { interrupted: true })).toBe('Fim do Ao Vivo (o app fechou antes de encerrar)')
})

describe('exports', () => {
  it('says how long the break was', () => {
    const events = readTimeline([
      row('session_start', null, '2026-12-22 20:00:00.000'),
      row('session_pause', null, '2026-12-22 20:10:00.000'),
      row('session_resume', null, '2026-12-22 20:25:00.000'),
      row('session_end', null, '2026-12-22 21:00:00.000')
    ])
    expect(timelineToMarkdown('A', events, 'America/Sao_Paulo'))
      .toContain('## 22 de dezembro de 2026\n\nIntervalo (pausas e tempo fora do Ao Vivo): 15 min\n\n- **17:00:00**')
  })

  it('writes Markdown by sitting, without turning names into formatting', () => {
    const events = readTimeline([
      row('session_start'),
      row('sfx_fired', { title: 'Grito *alto*\n# <b>' }),
      row('session_end', null, '2026-12-29 21:00:00.000')
    ])
    expect(timelineToMarkdown('A [casa]', events, 'America/Sao_Paulo')).toBe(
      '# A \\[casa\\]\n\n' +
      '## 22 de dezembro de 2026\n\n- **17:00:00** Início do Ao Vivo\n- **17:00:00** Efeito: Grito \\*alto\\* \\# \\<b\\>\n\n' +
      '## 29 de dezembro de 2026\n\n- **18:00:00** Fim do Ao Vivo\n'
    )
    expect(timelineToMarkdown('A', [])).toBe('# A\n\nNenhum evento registrado.\n')
  })

  it('writes JSON with the details', () => {
    const events = readTimeline([row('sanity_change', { name: 'Harvey', from: 80, to: 70 })])
    expect(JSON.parse(timelineToJson({ title: 'A', type: 'oneshot' }, events, new Date(0)))).toEqual({
      investigation: { title: 'A', type: 'oneshot' },
      exportedAt: '1970-01-01T00:00:00.000Z',
      events: [{
        at: '2026-12-22T20:00:00.250Z',
        type: 'sanity_change',
        text: 'Harvey perdeu 10 de Sanidade (80 → 70)',
        payload: { name: 'Harvey', from: 80, to: 70 }
      }]
    })
  })
})
