import { expect, it, vi } from 'vitest'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { CALM, tensionReducer } from '../../state/mythos-rules'
import { createMind, sanityReducer, statusOf } from '../../state/sanity-rules'
import { groupSanity } from '../../state/group-sanity'
import type { Mind } from '../../shared/types/sanity.types'
import { groupEvents, tensionEvents } from './recorder'

function group(...minds: Mind[]) {
  const { sanity, threshold } = groupSanity(minds, 'worst')
  return {
    investigators: minds.map((mind, i) => ({
      id: i + 1, investigation_id: 1, player_name: 'J', character_name: `P${i + 1}`,
      sanity: mind.sanity, status: statusOf(mind, false), in_session: 1 as const, vital: 'well' as const, held_rounds: 0, mind, external_id: null
    })),
    groupSanity: sanity,
    groupThreshold: threshold,
    losses: [],
    lastUndone: null
  }
}

it('records who lost Sanity and the limit that was crossed', () => {
  const other = createMind(60)
  const before = group(createMind(52), other)
  const after = group(sanityReducer(createMind(52), { type: 'sanity_lost', amount: 3 }), other)
  after.investigators[1] = before.investigators[1]
  expect(groupEvents(before, after)).toEqual([
    { type: 'sanity_change', payload: { investigatorId: 1, name: 'P1', from: 52, to: 49, groupSanity: 49 } },
    { type: 'threshold_crossed', payload: { from: 'normal', to: 'stressed', groupSanity: 49 } }
  ])
})

it('records a bout once, when it starts', () => {
  const due: Mind = { ...createMind(40), phase: { name: 'bout_due', insanity: { type: 'indefinite' } } }
  const bout = sanityReducer(due, { type: 'bout_started', kind: 'paranoia', rounds: 3 })
  expect(groupEvents(group(due), group(bout))).toEqual([
    { type: 'madness_triggered', payload: { investigatorId: 1, name: 'P1', kind: 'paranoia', rounds: 3, insanity: 'indefinite' } }
  ])
  expect(groupEvents(group(bout), group(sanityReducer(bout, { type: 'bout_ended' })))).toEqual([])
  const other = [{ type: 'bout_ended' }, { type: 'bout_started', kind: 'mania', rounds: 3 }] as const
  expect(groupEvents(group(bout), group(other.reduce(sanityReducer, bout)))).toMatchObject([{ type: 'madness_triggered', payload: { kind: 'mania' } }])
  expect(groupEvents(group(), group(bout))).toEqual([
    { type: 'threshold_crossed', payload: { from: 'normal', to: 'stressed', groupSanity: 40 } }
  ])
})

it('records a loss at its own time, the bout with its cause, and the correction', () => {
  vi.stubGlobal('window', { api: { updateInvestigator: async () => {} } })
  const store = useInvestigatorsStore
  store.getState().setInvestigators(group(createMind(60)).investigators)
  const events: ReturnType<typeof groupEvents> = []
  const stop = store.subscribe((state, before) => events.push(...groupEvents(before, state)))
  const { dispatchSanity, undoLastLoss } = store.getState()
  dispatchSanity(1, { type: 'sanity_lost', amount: 12 })
  const { at } = store.getState().losses[0]
  dispatchSanity(1, { type: 'sanity_gained', amount: 1 })
  dispatchSanity(1, { type: 'bout_started', kind: 'flee', rounds: 2 })
  undoLastLoss()
  stop()
  vi.unstubAllGlobals()

  const who = { investigatorId: 1, name: 'P1' }
  expect(events.filter(({ type }) => type !== 'threshold_crossed')).toEqual([
    { type: 'sanity_change', payload: { ...who, from: 60, to: 48, groupSanity: 48 }, at: new Date(at) },
    { type: 'sanity_change', payload: { ...who, from: 48, to: 49, groupSanity: 49 } },
    { type: 'madness_triggered', payload: { ...who, kind: 'flee', rounds: 2, insanity: 'indefinite', lossAt: at } },
    { type: 'sanity_undone', payload: { ...who, from: 49, to: 61, undone: { id: null, timestamp: at, from: 60, to: 48 } } }
  ])
  // Down with the loss, and back with the correction
  expect(events.filter(({ type }) => type === 'threshold_crossed').map(({ payload }) => payload.to)).toEqual(['stressed', 'normal'])
})

it('records the life of who falls', () => {
  vi.stubGlobal('window', { api: { updateInvestigator: () => Promise.resolve() } })
  const store = useInvestigatorsStore.getState()
  store.setInvestigators(group(createMind(60)).investigators)
  const changes: unknown[] = []
  const stop = useInvestigatorsStore.subscribe((state, previous) => changes.push(...groupEvents(previous, state).map(({ payload }) => payload.change)))
  for (const type of ['fell', 'con_passed', 'first_aid', 'con_failed', 'first_aid', 'medicine', 'fell', 'con_failed'] as const) store.dispatchVital(1, { type })
  stop()
  vi.unstubAllGlobals()
  expect(changes.filter(Boolean)).toEqual(['fell', 'held', 'stabilized', 'fell', 'stabilized', 'recovered', 'fell', 'died'])
})

it('records levels, the vacuum and the end of a pushed roll', () => {
  const step = (state: typeof CALM, event: Parameters<typeof tensionReducer>[1]) => {
    const next = tensionReducer(state, event)
    return { next, types: tensionEvents(state, next).map(({ type, payload }) => ({ type, ...payload })) }
  }
  const level = step(CALM, { type: 'level_set', level: 3 })
  expect(level.types).toEqual([{ type: 'mythos_level_change', from: 1, to: 3 }])
  const vacuum = step(level.next, { type: 'vacuum_started' })
  expect(vacuum.types).toEqual([{ type: 'mythos_level_change', event: 'vacuum' }])
  const push = step(vacuum.next, { type: 'push_started' })
  expect(push.types).toEqual([{ type: 'push_roll_start' }])
  expect(step(push.next, { type: 'push_ended', result: 'fail' }).types).toEqual([{ type: 'push_roll_fail' }])
  expect(step(push.next, { type: 'push_ended', result: null }).types).toEqual([])
})
