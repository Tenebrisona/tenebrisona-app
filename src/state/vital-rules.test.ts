import { expect, it } from 'vitest'
import type { VitalEvent } from '../shared/types/vital.types'
import { createMind } from './sanity-rules'
import { canBeShaken, heartOf, vitalReducer, WELL } from './vital-rules'

const after = (...types: VitalEvent['type'][]) => types.reduce<ReturnType<typeof vitalReducer>>((now, type) => now && vitalReducer(now, { type }), WELL)

it('counts the rounds of who is dying, and ends at the first failure', () => {
  expect(after('fell')).toEqual({ vital: 'dying', held_rounds: 0 })
  expect(after('fell', 'con_passed', 'con_passed')).toEqual({ vital: 'dying', held_rounds: 2 })
  expect(after('fell', 'con_passed', 'con_failed')).toBeNull()
})
it('needs the first aid before the medicine', () => {
  expect(after('fell', 'medicine')).toMatchObject({ vital: 'dying' })
  expect(after('fell', 'con_passed', 'first_aid')).toEqual({ vital: 'stable', held_rounds: 0 })
  expect(after('fell', 'first_aid', 'medicine')).toEqual(WELL)
})
it('sends who was stable back to the edge, and not to the grave', () => {
  expect(after('fell', 'con_passed', 'first_aid', 'con_failed')).toEqual({ vital: 'dying', held_rounds: 0 })
})
it('does nothing to who is well', () => {
  for (const type of ['con_passed', 'con_failed', 'first_aid', 'medicine', 'cleared'] as const) expect(after(type)).toBe(WELL)
})
it('has a heart that only gets slower and weaker, and never stops by itself', () => {
  const hearts = Array.from({ length: 12 }, (_, held) => heartOf(held))
  hearts.slice(1).forEach(({ bpm, strength }, i) => {
    expect(bpm).toBeLessThanOrEqual(hearts[i].bpm)
    expect(strength).toBeLessThanOrEqual(hearts[i].strength)
  })
  expect(hearts.at(-1)).toEqual({ bpm: 36, strength: 0.4 })
})

it('spares the mind of who is unconscious', () => {
  const mind = createMind(50)
  expect((['well', 'dying', 'stable'] as const).map((vital) => canBeShaken({ mind, vital }))).toEqual([true, false, true])
})
