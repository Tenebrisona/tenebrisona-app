import { describe, expect, it } from 'vitest'
import { sanityReducer, createMind } from './sanity-rules'
import { alignEvents, followSheet, importableOf, mindOfMember, toSanityEvents, toSnapshot } from './vtt-rules'
import { toStage } from './vtt-stage'
import { NO_CHASE } from './chase-rules'
import { FULL_VOLUMES, NOTHING_MUTED } from './submix-rules'
import type { Investigator } from '../shared/types/investigation.types'
import type { Mind, SanityEvent } from '../shared/types/sanity.types'
import type { VttIncomingEvent } from '../shared/types/vtt.types'

const who = { externalId: 'a1' }
const random = () => 0.35
const after = (mind: Mind, ...events: SanityEvent[]) => events.reduce(sanityReducer, mind)
const take = (mind: Mind, event: VttIncomingEvent) => after(mind, ...toSanityEvents(event, mind, random))
const bout = { type: 'sanity.bout', ...who, kind: 'faint', rounds: 2 } as const

const sane = createMind(60)
const waiting = after(sane, { type: 'sanity_lost', amount: 5 })
const due = after(waiting, { type: 'int_check_passed', hours: 3 })
const inBout = after(due, { type: 'bout_started', kind: 'mania', rounds: 9 })
const latent = after(inBout, { type: 'bout_ended' })
const indefinite = after(sane, { type: 'sanity_lost', amount: 12 })
const permanent = after(createMind(3), { type: 'sanity_lost', amount: 3 })

describe('a bout from the tabletop', () => {
  it.each([['sane', sane], ['int_check', waiting], ['bout_due', due], ['bout', inBout], ['latent', latent], ['indefinite', indefinite]])(
    'starts from %s, and leaves the Sanity as it was', (_name, mind) => {
      const next = take(mind, bout)
      expect(next.phase).toMatchObject({ name: 'bout', bout: { kind: 'faint', rounds: 2 } })
      expect({ ...next, phase: null }).toEqual({ ...mind, phase: null })
    })

  it('brings the insanity that was missing, and keeps the one that was there', () => {
    expect(toSanityEvents(bout, waiting, random)).toEqual([{ type: 'int_check_passed', hours: 4 }, { type: 'bout_started', kind: 'faint', rounds: 2 }])
    expect(take(sane, bout).phase).toMatchObject({ insanity: { type: 'temporary', hours: 4 } })
    expect(take(latent, bout).phase).toMatchObject({ insanity: { type: 'temporary', hours: 3 } })
    expect(take(indefinite, bout).phase).toMatchObject({ insanity: { type: 'indefinite' } })
  })

  it('rolls what did not come, and changes nothing in who lost all the Sanity', () => {
    expect(take(sane, { type: 'sanity.bout', ...who }).phase).toMatchObject({ bout: { kind: 'paranoia', rounds: 4 } })
    expect(take(permanent, bout)).toEqual(permanent)
  })
})

it('ends what the sheet no longer has, from wherever the mind is', () => {
  const end = { type: 'sanity.temporary_end', ...who } as const
  for (const mind of [sane, waiting, due, inBout, latent]) expect(take(mind, end).phase).toEqual({ name: 'sane' })
  expect(take(take(indefinite, bout), end).phase).toEqual({ name: 'latent', insanity: { type: 'indefinite' } })
  expect(take(indefinite, { type: 'sanity.indefinite_end', ...who })).toMatchObject({ sanity: 48, dayStart: 48, dayLoss: 0, phase: { name: 'sane' } })
  expect(take(latent, { type: 'sanity.indefinite_end', ...who })).toEqual(latent)
  expect(take(waiting, { type: 'sanity.day_end', ...who })).toMatchObject({ dayStart: 55, dayLoss: 0 })
})

describe('the conditions of the sheet', () => {
  const align = (mind: Mind, sheet: Parameters<typeof alignEvents>[0]) => after(mind, ...alignEvents(sheet, random))

  it('start a bout when the Keeper marks them, and wait for the INT roll of a loss that marked them', () => {
    const start = { type: 'sanity.temporary_start', ...who } as const
    expect(take(sane, start).phase).toMatchObject({ name: 'bout', insanity: { type: 'temporary' }, bout: { kind: 'paranoia', rounds: 4 } })
    for (const mind of [waiting, due, inBout, latent, permanent]) expect(take(mind, start)).toEqual(mind)
    for (const mind of [waiting, due]) {
      expect(take(mind, { type: 'investigator.sync', ...who, isTemporary: true })).toEqual(mind)
      expect(alignEvents({ isTemporary: true }, random, mind.phase.name)).toEqual([])
    }
  })

  it('leave the scar of an indefinite insanity, without a bout and without ending one', () => {
    const start = { type: 'sanity.indefinite_start', ...who } as const
    for (const mind of [sane, waiting, latent]) expect(take(mind, start).phase).toEqual({ name: 'latent', insanity: { type: 'indefinite' } })
    expect(take(due, start).phase).toEqual({ name: 'bout_due', insanity: { type: 'indefinite' } })
    expect(take(inBout, start).phase).toEqual({ name: 'bout', insanity: { type: 'indefinite' }, bout: { kind: 'mania', rounds: 9 } })
    expect(take(permanent, start)).toEqual(permanent)
  })

  it('bring the day, so that the next loss completes the fifth of it', () => {
    const mind = align(createMind(49), { dayLoss: 11 })
    expect(mind).toEqual({ ...createMind(49), dayStart: 60, dayLoss: 11 })
    expect(after(mind, { type: 'sanity_lost', amount: 1 }).phase).toEqual({ name: 'bout_due', insanity: { type: 'indefinite' } })
    expect(align(mind, { dayLoss: 11 })).toBe(mind)
  })

  it('are quiet when the table connects, and what they do not have ends nothing', () => {
    expect(align(sane, { isTemporary: true }).phase).toEqual({ name: 'latent', insanity: { type: 'temporary', hours: 4 } })
    expect(align(sane, { isTemporary: true, isIndefinite: true }).phase).toEqual({ name: 'latent', insanity: { type: 'indefinite' } })
    expect(align(inBout, { isTemporary: true })).toBe(inBout)
    expect(align(latent, { isTemporary: false, isIndefinite: false })).toBe(latent)
  })

  it('come with the values of the sheet when the Keeper asks, and the same Sanity is no correction', () => {
    const sync = { type: 'investigator.sync', ...who, sanity: 40, mythos: 10, dayLoss: 3 } as const
    expect(take(sane, sync)).toEqual({ ...createMind(40, 10), dayStart: 43, dayLoss: 3 })
    expect(toSanityEvents({ ...sync, sanity: 60 }, sane).map(({ type }) => type)).toEqual(['mythos_changed', 'day_loss_set'])
  })

  it('follow who was not imported yet, and come with who is', () => {
    const member = { externalId: 'a1', characterName: 'Lia', sanity: 49, dayLoss: 11 }
    const ill = followSheet(member, { type: 'sanity.indefinite_start', ...who })
    expect(ill).toEqual({ ...member, isIndefinite: true })
    expect(followSheet(ill, { type: 'investigator.sync', ...who, sanity: 30 })).toEqual({ ...ill, sanity: 30 })
    expect(mindOfMember(ill)).toEqual({ ...createMind(49), dayStart: 60, dayLoss: 11, phase: { name: 'latent', insanity: { type: 'indefinite' } } })
  })
})

it('imports without asking only who has a Sanity and a name of their own', () => {
  const member = (externalId: string, characterName: string, sanity?: number) => ({ externalId, characterName, ...(sanity !== undefined && { sanity }) })
  const here = { character_name: 'Rui', external_id: 'x' } as Investigator
  const party = [member('a1', 'Lia', 50), member('a2', 'LÍA', 40), member('a3', 'Rui', 40), member('a4', 'Zoé'), member('x', 'Rui', 60), member('a5', 'Ana', 0)]
  expect(importableOf(party, [here]).map(({ externalId }) => externalId)).toEqual(['a1', 'a5'])
})

it('takes the Mythos with the maximum, and nothing from what is not about the mind', () => {
  expect(take(sane, { type: 'sanity.mythos', ...who, mythos: 50 })).toMatchObject({ mythos: 50, sanity: 49, dayLoss: 0 })
  for (const event of [{ type: 'audio.stop_all' }, { type: 'session.pause', paused: true }, { type: 'investigator.status', ...who, isDead: true }] as const) {
    expect(toSanityEvents(event, sane)).toEqual([])
  }
})

it('follows the sheet of who was not imported yet', () => {
  const member = { externalId: 'a1', characterName: 'Lia', sanity: 60 }
  expect(followSheet(member, { type: 'sanity.loss', ...who, points: 99 })).toEqual({ ...member, sanity: 0 })
  expect(followSheet(member, { type: 'sanity.mythos', ...who, mythos: 45 })).toEqual({ ...member, sanity: 54, mythos: 45 })
  expect(followSheet(member, { type: 'investigator.status', ...who, isDead: true })).toEqual({ ...member, isDead: true })
  expect(followSheet(member, { type: 'sanity.day_end', ...who })).toBe(member)
})

it('tells the scenes without their notes or steps', () => {
  const scene = { id: 4, investigation_id: 1, name: 'O Porão', notes: 'secret', show_in_live: 1 as const, position: 0, kind: 'sequential' as const, steps: [] }
  const stage = toStage({
    investigation: { id: 1, title: 'A Casa' }, isLive: true, isPaused: false, assets: [], playlists: [], scenes: [scene], loadout: { loops: [], effects: [] },
    playingIds: new Set(), playback: null, runningSceneId: 4, atmosphereId: null, hasStings: false,
    volume: { master: 1, volumes: FULL_VOLUMES, muted: NOTHING_MUTED, dialogueMode: false }
  })
  const investigator: Investigator = {
    id: 1, investigation_id: 1, player_name: 'Ana', character_name: 'Lia', sanity: 48, status: 'insane', mind: take(indefinite, bout), external_id: 'a1', in_session: 1, vital: 'well', held_rounds: 0
  }
  const snapshot = toSnapshot(
    { investigators: [investigator], groupSanity: 47.6, groupThreshold: 'normal' }, { level: 1, isVacuum: false, isPushing: false, lastPush: null }, NO_CHASE, stage, (id) => id === 1
  )
  expect(snapshot.scenes).toEqual([{ id: 4, name: 'O Porão', kind: 'sequential', isActive: true, hasStings: false }])
  expect(snapshot).toMatchObject({ investigation: { id: 1, title: 'A Casa' }, groupSanity: 48 })
  expect(snapshot.investigators).toEqual([{
    id: 1, externalId: 'a1', characterName: 'Lia', sanity: 48, maxSanity: 99, mythos: 0, dayStart: 60, dayLoss: 12, isDead: false,
    phase: 'bout', insanity: 'indefinite', hasScar: true, bout: { kind: 'faint', rounds: 2 }, hasWhisperListener: true
  }])
})
