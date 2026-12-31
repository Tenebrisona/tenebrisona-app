import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Investigator } from '../shared/types/investigation.types'
import type { PhoneAct, PhoneActMessage, PhoneSheet } from '../shared/types/whisper.types'
import { useInvestigatorsStore } from './investigators.store'
import { applyPhoneAct, followPhones, toPhoneSheet, usePhoneNewsStore } from './phone-link'
import { createMind } from './sanity-rules'
import { useWhisperStore } from './whisper.store'

const powers = { canEdit: true, isListening: true }
const harvey = (patch: Partial<Investigator> = {}): Investigator => ({
  id: 1, investigation_id: 5, player_name: 'Ana', character_name: 'Harvey', sanity: 60, status: 'alive', mind: createMind(60, 11), in_session: 1, vital: 'well', held_rounds: 0, external_id: null, ...patch
} as Investigator)
const act = (act: PhoneAct): PhoneActMessage => ({ investigatorId: 1, actId: 'a', act })
const first = () => useInvestigatorsStore.getState().investigators[0]

let tellAct: (message: PhoneActMessage) => void
const publishWhisperSheets = vi.fn((sheets: PhoneSheet[]) => Promise.resolve(void sheets))
const answerWhisperAct = vi.fn(() => Promise.resolve())

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('window', {
    api: {
      updateInvestigator: () => Promise.resolve(), getSettings: () => Promise.resolve({ whisperPlayersEdit: true }), publishWhisperSheets, answerWhisperAct,
      onWhisperAct: (listener: typeof tellAct) => { tellAct = listener; return () => {} }
    }
  })
  usePhoneNewsStore.setState({ news: [] })
  useWhisperStore.setState({ canPlayersEdit: true })
  useInvestigatorsStore.getState().setInvestigators([harvey()])
})

describe('the sheet of a phone', () => {
  it('has the rules already applied', () => {
    expect(toPhoneSheet(harvey(), powers)).toMatchObject({ sanity: 60, maxSanity: 88, phase: 'sane', canLose: true, canGain: true, canEdit: true })
    const bout = { ...createMind(30), phase: { name: 'bout', insanity: { type: 'temporary', hours: 3 }, bout: { kind: 'flee', rounds: 4 } } } as const
    expect(toPhoneSheet(harvey({ mind: bout }), powers)).toMatchObject({ canLose: false, insanity: 'temporary', bout: { label: 'Fuga em pânico', rounds: 4, omen: 7 } })
  })
  it('lets the dead write, and change nothing', () => {
    expect(toPhoneSheet(harvey({ status: 'dead' }), powers)).toMatchObject({ isDead: true, canEdit: false, canLose: false, canGain: false, canWrite: true })
  })
  it('lets who is away tonight read and write, and change nothing', () => {
    expect(toPhoneSheet(harvey({ in_session: 0 }), powers)).toMatchObject({ sanity: 60, canEdit: false, canWrite: true })
  })
})

describe('an act of a player', () => {
  it('goes by the same rules as the buttons of the Keeper, and can be undone', () => {
    expect(applyPhoneAct(act({ kind: 'sanity', change: -5 }), true)).toBe(true)
    expect(first()).toMatchObject({ sanity: 55, mind: { phase: { name: 'int_check' } } })
    expect(usePhoneNewsStore.getState().news).toMatchObject([{ name: 'Harvey', kind: 'sanity', change: -5 }])
    expect(applyPhoneAct(act({ kind: 'int_check', passed: true }), true)).toBe(true)
    expect(first().mind.phase.name).toBe('bout_due')
    expect(applyPhoneAct(act({ kind: 'sanity', change: -1 }), true)).toBe(false)
    useInvestigatorsStore.getState().undoLastLoss()
    expect(first()).toMatchObject({ sanity: 60, mind: { phase: { name: 'sane' } } })
  })
  it('of who is away tonight is refused, except a letter', () => {
    useInvestigatorsStore.getState().setInvestigators([harvey({ in_session: 0, vital: 'dying' })])
    expect(applyPhoneAct(act({ kind: 'sanity', change: -5 }), true)).toBe(false)
    expect(applyPhoneAct(act({ kind: 'con_check', passed: false }), true)).toBe(false)
    expect(first()).toMatchObject({ sanity: 60, status: 'alive' })
    expect(applyPhoneAct(act({ kind: 'letter', text: 'Chego tarde' }), true)).toBe(true)
  })
  it('tells the rolls, each one in the place of the last change of the same investigator', () => {
    const news = () => usePhoneNewsStore.getState().news
    applyPhoneAct(act({ kind: 'letter', text: 'Oi' }), true)
    applyPhoneAct(act({ kind: 'sanity', change: -5 }), true)
    applyPhoneAct(act({ kind: 'int_check', passed: true }), true)
    expect(news()).toMatchObject([{ kind: 'letter' }, { kind: 'int_check', passed: true }])
    useInvestigatorsStore.getState().dispatchVital(1, { type: 'fell' })
    applyPhoneAct(act({ kind: 'con_check', passed: true }), true)
    expect(news().at(-1)).toMatchObject({ kind: 'con_check', passed: true, heldRounds: 1 })
    useInvestigatorsStore.getState().dispatchVital(1, { type: 'first_aid' })
    applyPhoneAct(act({ kind: 'con_check', passed: false }), true)
    expect(first().vital).toBe('dying')
    expect(news()).toMatchObject([{ kind: 'letter' }, { kind: 'con_check', passed: false }])
  })
  it('tells what really changed', () => {
    applyPhoneAct(act({ kind: 'sanity', change: 99 }), true)
    expect(usePhoneNewsStore.getState().news).toMatchObject([{ change: 28 }])
    expect(applyPhoneAct(act({ kind: 'sanity', change: 1 }), true)).toBe(false)
  })
  it('rolls for the life of who is dying, and only of them', () => {
    expect(applyPhoneAct(act({ kind: 'con_check', passed: true }), true)).toBe(false)
    useInvestigatorsStore.getState().dispatchVital(1, { type: 'fell' })
    expect(applyPhoneAct(act({ kind: 'con_check', passed: true }), true)).toBe(true)
    expect(toPhoneSheet(first(), powers).vital).toEqual({ isDying: true, heldRounds: 1, bpm: 92 })
    expect(toPhoneSheet(first(), powers).canLose).toBe(false)
    expect(applyPhoneAct(act({ kind: 'sanity', change: -1 }), true)).toBe(false)
    expect(applyPhoneAct(act({ kind: 'con_check', passed: false }), true)).toBe(true)
    expect(first().status).toBe('dead')
    expect(usePhoneNewsStore.getState().news).toMatchObject([{ kind: 'death' }])
    // The Keeper goes back on it
    useInvestigatorsStore.getState().setDead(1, false)
    expect(first()).toMatchObject({ status: 'alive', vital: 'dying', held_rounds: 1 })
  })
  it('is refused while the Keeper does not allow it, except a letter', () => {
    expect(applyPhoneAct(act({ kind: 'sanity', change: -5 }), false)).toBe(false)
    expect(first().sanity).toBe(60)
    expect(applyPhoneAct(act({ kind: 'letter', text: 'Eu minto' }), false)).toBe(true)
    expect(applyPhoneAct({ ...act({ kind: 'letter', text: 'x' }), investigatorId: 9 }, true)).toBe(false)
  })
})

it('sends the new sheet before the answer, and leaves the phones reading when the session ends', async () => {
  const onLetter = vi.fn()
  const stop = followPhones(onLetter)
  await Promise.resolve()
  expect(publishWhisperSheets).toHaveBeenLastCalledWith([expect.objectContaining({ sanity: 60, canEdit: true })])
  tellAct(act({ kind: 'sanity', change: -2 }))
  expect(publishWhisperSheets).toHaveBeenLastCalledWith([expect.objectContaining({ sanity: 58 })])
  expect(publishWhisperSheets.mock.invocationCallOrder.at(-1)).toBeLessThan(answerWhisperAct.mock.invocationCallOrder[0])
  expect(answerWhisperAct).toHaveBeenCalledWith(1, 'a', true)
  tellAct(act({ kind: 'letter', text: 'Oi' }))
  expect(onLetter).toHaveBeenCalledWith({ id: 1, name: 'Harvey' }, 'Oi')
  useWhisperStore.setState({ canPlayersEdit: false })
  await Promise.resolve()
  expect(publishWhisperSheets).toHaveBeenLastCalledWith([expect.objectContaining({ canEdit: false })])
  stop()
  expect(publishWhisperSheets).toHaveBeenLastCalledWith([expect.objectContaining({ canEdit: false, canWrite: false })])
  expect(usePhoneNewsStore.getState().news).toEqual([])
})
