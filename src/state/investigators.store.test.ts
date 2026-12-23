import { beforeEach, describe, expect, it } from 'vitest'
import { useInvestigatorsStore } from './investigators.store'
import type { Investigator } from '../shared/types/investigation.types'

const row = (id: number, data: Partial<Investigator> = {}): Investigator => ({
  id,
  investigation_id: 1,
  player_name: `Player ${id}`,
  character_name: `Character ${id}`,
  sanity: 60,
  status: 'alive',
  ...data
})

const store = () => useInvestigatorsStore.getState()
const investigator = (id: number) => store().investigators.find((i) => i.id === id)!

describe('investigators store', () => {
  beforeEach(() => {
    store().setInvestigators([])
    store().setGroupMode('average')
  })

  it('has no group value when nobody counts', () => {
    expect(store().groupSanity).toBeNull()
    expect(store().groupThreshold).toBe('normal')
  })

  it('loads rows with a mind', () => {
    store().setInvestigators([row(1), row(2, { sanity: 40 })])

    expect(investigator(1).mind).toMatchObject({ sanity: 60, phase: { name: 'sane' } })
    expect(store().groupSanity).toBe(50)
  })

  it('loads an insane row as latent indefinite insanity', () => {
    store().setInvestigators([row(1, { status: 'insane' })])

    expect(investigator(1).status).toBe('insane')
    expect(investigator(1).mind.phase).toEqual({ name: 'latent', insanity: { type: 'indefinite' } })
  })

  it('loads a row without sanity as permanently insane', () => {
    store().setInvestigators([row(1, { sanity: 0 })])

    expect(investigator(1).mind.phase.name).toBe('permanent')
    expect(investigator(1).status).toBe('insane')
  })

  it('mirrors the mind into sanity and status', () => {
    store().setInvestigators([row(1)])

    store().dispatchSanity(1, { type: 'sanity_lost', amount: 5 })
    expect(investigator(1)).toMatchObject({ sanity: 55, status: 'alive' })

    store().dispatchSanity(1, { type: 'int_check_passed', hours: 4 })
    expect(investigator(1).status).toBe('insane')
    expect(store().groupSanity).toBe(55)
  })

  it('keeps the mind on upsert', () => {
    store().setInvestigators([row(1)])
    store().dispatchSanity(1, { type: 'sanity_lost', amount: 2 })
    const { mind } = investigator(1)

    store().upsertInvestigator(row(1, { sanity: 58, character_name: 'Renamed' }))

    expect(investigator(1).character_name).toBe('Renamed')
    expect(investigator(1).mind).toBe(mind)
  })

  it('corrects the mind when the upserted sanity differs', () => {
    store().setInvestigators([row(1)])
    store().dispatchSanity(1, { type: 'sanity_lost', amount: 5 })
    store().dispatchSanity(1, { type: 'int_check_passed', hours: 4 })

    store().upsertInvestigator(row(1, { sanity: 30 }))

    expect(investigator(1)).toMatchObject({ sanity: 30, status: 'insane' })
    expect(investigator(1).mind.phase.name).toBe('bout_due')
    expect(store().groupSanity).toBe(30)
  })

  it('adds and removes investigators', () => {
    store().upsertInvestigator(row(1))
    store().upsertInvestigator(row(2, { sanity: 20 }))
    expect(store().groupSanity).toBe(40)

    store().removeInvestigator(2)
    expect(store().groupSanity).toBe(60)

    store().removeInvestigator(1)
    expect(store().groupSanity).toBeNull()
  })

  it('leaves the dead out and ignores their events', () => {
    store().setInvestigators([row(1), row(2, { sanity: 10, status: 'dead' })])
    expect(store().groupSanity).toBe(60)

    const before = store()
    store().dispatchSanity(2, { type: 'sanity_lost', amount: 3 })

    expect(store()).toBe(before)
    expect(investigator(2)).toMatchObject({ sanity: 10, status: 'dead' })
  })

  it('switches the group mode', () => {
    store().setInvestigators([row(1), row(2, { sanity: 16 })])

    store().setGroupMode('worst')
    expect(store()).toMatchObject({ groupSanity: 16, groupThreshold: 'broken' })

    store().setGroupMode('average')
    expect(store()).toMatchObject({ groupSanity: 38, groupThreshold: 'stressed' })
  })

  it('keeps the state when an event has no effect', () => {
    store().setInvestigators([row(1)])
    const before = store()

    store().dispatchSanity(1, { type: 'bout_ended' })
    store().dispatchSanity(99, { type: 'sanity_lost', amount: 3 })

    expect(store()).toBe(before)
  })
})
