import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMind, statusOf } from './sanity-rules'
import { chosenInvestigator, flushInvestigators, openInvestigators, saveGroupMode, useInvestigatorsStore } from './investigators.store'
import { DEFAULT_SETTINGS } from '../shared/types/settings.types'
import type { Investigator } from '../shared/types/investigation.types'

const row = (id: number, { sanity = 60, isDead = false } = {}): Investigator => {
  const mind = createMind(sanity)
  return {
    id,
    investigation_id: 1,
    player_name: `Player ${id}`,
    character_name: `Character ${id}`,
    sanity: mind.sanity,
    status: statusOf(mind, isDead),
    in_session: 1, vital: 'well', held_rounds: 0,
    mind,
    external_id: null
  }
}
const updateInvestigator = vi.fn<(id: number, data: object) => Promise<void>>(async () => {})

const getInvestigators = vi.fn<(id: number) => Promise<Investigator[]>>()
const getSettings = vi.fn()
const updateSettings = vi.fn()

const store = () => useInvestigatorsStore.getState()
const investigator = (id: number) => store().investigators.find((i) => i.id === id)!

describe('investigators store', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { api: { updateInvestigator, getInvestigators, getSettings, updateSettings } })
    updateInvestigator.mockClear()
    getSettings.mockReset().mockResolvedValue(DEFAULT_SETTINGS)
    updateSettings.mockReset().mockResolvedValue(undefined)
    useInvestigatorsStore.setState(useInvestigatorsStore.getInitialState(), true)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('pairs an investigator with its actor, takes the actor from who had it, and saves both', () => {
    store().setInvestigators([{ ...row(1), external_id: 'a1' }, row(2)])
    store().linkExternal(2, 'a1')
    expect([investigator(1).external_id, investigator(2).external_id]).toEqual([null, 'a1'])
    updateInvestigator.mockClear()
    store().linkExternal(2, 'a1')
    store().linkExternal(9, 'a1')
    expect(updateInvestigator).not.toHaveBeenCalled()
    expect(investigator(2).external_id).toBe('a1')
  })

  it('has no group value when nobody counts', () => {
    expect(store().groupSanity).toBeNull()
    expect(store().groupThreshold).toBe('normal')
  })

  it('loads the rows as they were saved, without saving them again', () => {
    const saved = row(1)
    store().setInvestigators([saved, row(2, { sanity: 40 })])
    expect(investigator(1)).toBe(saved)
    expect(store().groupSanity).toBe(50)
    expect(updateInvestigator).not.toHaveBeenCalled()
  })

  it('saves each change at once, with the whole mind', async () => {
    store().setInvestigators([row(1, { sanity: 80 })])
    store().dispatchSanity(1, { type: 'sanity_lost', amount: 10 })
    expect(updateInvestigator).toHaveBeenLastCalledWith(1, {
      player_name: 'Player 1',
      character_name: 'Character 1',
      status: 'alive',
      mind: { sanity: 70, mythos: 0, dayStart: 80, dayLoss: 10, phase: { name: 'int_check' } },
      in_session: 1, vital: 'well', held_rounds: 0,
      external_id: null
    })
    expect(await flushInvestigators()).toBe(true)
  })

  it('edits the names and the death without touching the mind', () => {
    store().setInvestigators([row(1)])
    store().dispatchSanity(1, { type: 'sanity_lost', amount: 12 })
    const { mind } = investigator(1)
    const names = { player_name: 'Ana', character_name: 'Renamed' }

    store().editInvestigator(1, { ...names, isDead: true, events: [] })
    expect(investigator(1)).toMatchObject({ ...names, status: 'dead' })
    expect(store().groupSanity).toBeNull()

    store().editInvestigator(1, { ...names, isDead: false, events: [] })
    expect(investigator(1).status).toBe('insane')
    expect(investigator(1).mind).toBe(mind)
  })

  it('corrects a dead investigator in one step, without bringing them back', () => {
    store().setInvestigators([row(1), row(2, { sanity: 10, isDead: true })])
    const seen: (number | null)[] = []
    const unsubscribe = useInvestigatorsStore.subscribe((state) => seen.push(state.groupSanity))
    const { player_name, character_name } = investigator(2)
    store().editInvestigator(2, {
      player_name, character_name, isDead: true,
      events: [{ type: 'mythos_changed', mythos: 5 }, { type: 'sanity_corrected', sanity: 30 }]
    })
    unsubscribe()
    expect(seen).toEqual([60])
    expect(investigator(2)).toMatchObject({ sanity: 30, status: 'dead', mind: { sanity: 30, mythos: 5 } })
    expect(updateInvestigator).toHaveBeenCalledTimes(1)
  })

  it('mirrors the mind into sanity and status', () => {
    store().setInvestigators([row(1)])

    store().dispatchSanity(1, { type: 'sanity_lost', amount: 5 })
    expect(investigator(1)).toMatchObject({ sanity: 55, status: 'alive' })

    store().dispatchSanity(1, { type: 'int_check_passed', hours: 4 })
    expect(investigator(1).status).toBe('insane')
    expect(store().groupSanity).toBe(55)
  })

  it('adds and removes investigators', () => {
    store().addInvestigator(row(1))
    store().addInvestigator(row(2, { sanity: 20 }))
    expect(store().groupSanity).toBe(40)

    store().removeInvestigator(2)
    expect(store().groupSanity).toBe(60)

    store().removeInvestigator(1)
    expect(store().groupSanity).toBeNull()
  })

  it('leaves the dead out and ignores their events', () => {
    store().setInvestigators([row(1), row(2, { sanity: 10, isDead: true })])
    expect(store().groupSanity).toBe(60)

    const before = store()
    store().dispatchSanity(2, { type: 'sanity_lost', amount: 3 })

    expect(store()).toBe(before)
    expect(investigator(2)).toMatchObject({ sanity: 10, status: 'dead' })
  })

  it('leaves out who is away today, and brings them back as they were', async () => {
    store().setInvestigators([row(1, { sanity: 20 }), row(2, { sanity: 80 })])
    store().chooseInvestigator(1)
    const before = store().investigators[0]
    store().setInSession(1, false)
    expect(store()).toMatchObject({ groupSanity: 80, groupThreshold: 'normal' })
    expect(store().investigators[0]).toEqual({ ...before, in_session: 0 })
    expect(chosenInvestigator(store())?.id).toBe(2)
    await flushInvestigators()
    expect(updateInvestigator).toHaveBeenLastCalledWith(1, expect.objectContaining({ in_session: 0, mind: before.mind }))
    store().setInSession(1, true)
    expect(store().investigators[0]).toEqual(before)
    expect(store().groupSanity).toBe(50)
    expect(chosenInvestigator(store())?.id).toBe(1)
    await flushInvestigators()
  })

  it('switches the group mode', () => {
    store().setInvestigators([row(1), row(2, { sanity: 16 })])

    store().setGroupMode('worst')
    expect(store()).toMatchObject({ groupSanity: 16, groupThreshold: 'broken' })

    store().setGroupMode('average')
    expect(store()).toMatchObject({ groupSanity: 38, groupThreshold: 'stressed' })
  })

  describe('what the sound follows', () => {
    beforeEach(() => void getInvestigators.mockReset().mockResolvedValue([row(1), row(2, { sanity: 16 })]))

    it('is read before the group is there', async () => {
      getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, groupSanityMode: 'worst' })
      const seen: string[] = []
      const unsubscribe = useInvestigatorsStore.subscribe((state) => seen.push(state.groupThreshold))
      await openInvestigators(1)
      unsubscribe()
      expect(store()).toMatchObject({ groupMode: 'worst', groupSanity: 16 })
      expect(seen).not.toContain('stressed')
    })

    it('is saved, and stays in use when it cannot be', async () => {
      await openInvestigators(1)
      await saveGroupMode('worst')
      expect(updateSettings).toHaveBeenLastCalledWith({ groupSanityMode: 'worst' })
      await saveGroupMode('average')

      updateSettings.mockRejectedValueOnce(new Error('disk'))
      await expect(saveGroupMode('worst')).rejects.toThrow('disk')
      expect(store().groupSanity).toBe(16)
      // The settings still have the old one
      await openInvestigators(1)
      expect(store().groupMode).toBe('worst')
    })

    it('does not keep the group closed when it cannot be read, and is read the next time', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      getSettings.mockRejectedValueOnce(new Error('disk'))
      expect(await openInvestigators(1)).toBe(true)
      expect(store()).toMatchObject({ groupMode: 'average', groupSanity: 38 })
      getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS, groupSanityMode: 'worst' })
      await openInvestigators(1)
      expect(store().groupMode).toBe('worst')
      log.mockRestore()
    })
  })

  it('shows that a change is not saved, until the newest one is', async () => {
    vi.useFakeTimers()
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      updateInvestigator.mockRejectedValueOnce(new Error('disk full'))
      store().setInvestigators([row(1)])
      store().dispatchSanity(1, { type: 'sanity_lost', amount: 1 })
      store().dispatchSanity(1, { type: 'sanity_lost', amount: 2 })
      expect(await flushInvestigators()).toBe(false)
      expect(store().saveError?.()).toContain('ainda não foi salva')
      expect(investigator(1).sanity).toBe(57)

      await vi.advanceTimersByTimeAsync(1000)
      expect(store().saveError).toBeNull()
      expect(updateInvestigator.mock.lastCall).toMatchObject([1, { mind: { sanity: 57, dayLoss: 3 } }])
    } finally {
      log.mockRestore()
      vi.useRealTimers()
    }
  })

  it('does not read over a change that is not saved', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    updateInvestigator.mockRejectedValueOnce(new Error('disk full'))
    getInvestigators.mockResolvedValue([row(1)])
    store().setInvestigators([row(1)])
    store().dispatchSanity(1, { type: 'sanity_lost', amount: 1 })
    expect(await openInvestigators(1)).toBe(false)
    expect(investigator(1).sanity).toBe(59)

    // The next try saves it first
    getInvestigators.mockResolvedValue([row(1, { sanity: 59 }), row(2)])
    expect(await openInvestigators(1)).toBe(true)
    expect(updateInvestigator).toHaveBeenCalledTimes(2)
    expect(store().investigators).toHaveLength(2)
    log.mockRestore()
  })

  it('never saves an investigator that was removed with a change waiting', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    updateInvestigator.mockRejectedValueOnce(new Error('disk full'))
    store().setInvestigators([row(1), row(2)])
    store().dispatchSanity(1, { type: 'sanity_lost', amount: 1 })
    await flushInvestigators()
    store().removeInvestigator(1)
    expect(await flushInvestigators()).toBe(true)
    expect(updateInvestigator).toHaveBeenCalledTimes(1)
    expect(store()).toMatchObject({ groupSanity: 60, investigators: [{ id: 2 }] })
    log.mockRestore()
  })

  it('keeps who takes the loss, for each investigation and even out of play', () => {
    const others = [row(3), row(4)].map((item) => ({ ...item, investigation_id: 2 }))
    const chosen = () => chosenInvestigator(store())?.id
    expect(chosen()).toBeUndefined()

    store().setInvestigators([row(1, { isDead: true }), row(2), row(5)])
    expect(chosen()).toBe(2)
    store().chooseInvestigator(5)
    store().setInvestigators(others)
    expect(chosen()).toBe(3)
    store().chooseInvestigator(4)
    store().setInvestigators([row(1), row(2), row(5)])
    expect(chosen()).toBe(5)

    store().dispatchSanity(5, { type: 'sanity_lost', amount: 60 })
    expect(investigator(5).mind.phase.name).toBe('permanent')
    expect(chosen()).toBe(5)
    store().removeInvestigator(5)
    expect(chosen()).toBe(1)
  })

  describe('undoing the last loss', () => {
    const lose = (id: number, amount: number) => store().dispatchSanity(id, { type: 'sanity_lost', amount })

    it('gives back the points, the phase and the sound of the group in one change, and saves it', () => {
      const saved = row(1, { sanity: 52 })
      store().setInvestigators([saved])
      lose(1, 20)
      store().dispatchSanity(1, { type: 'bout_started', kind: 'flee', rounds: 2 })
      expect(store()).toMatchObject({ groupSanity: 32, groupThreshold: 'stressed' })
      const seen: string[] = []
      const unsubscribe = useInvestigatorsStore.subscribe((state) => seen.push(state.groupThreshold))
      store().undoLastLoss()
      unsubscribe()
      expect(seen).toEqual(['normal'])
      expect(investigator(1)).toEqual(saved)
      expect(store()).toMatchObject({ groupSanity: 52, losses: [], lastUndone: { from: 32, to: 52, loss: { from: 52, to: 32 } } })
    })

    it('goes back step by step, across the group, and then does nothing', () => {
      store().setInvestigators([row(1), row(2)])
      lose(1, 1)
      lose(2, 2)
      lose(1, 3)
      const points = () => [investigator(1).sanity, investigator(2).sanity]
      const seen = Array.from({ length: 3 }, () => (store().undoLastLoss(), points()))
      expect(seen).toEqual([[59, 58], [59, 60], [60, 60]])
      const before = store()
      store().undoLastLoss()
      expect(store()).toBe(before)
    })

    it('respects what the Keeper edited later', () => {
      store().setInvestigators([row(1), row(2)])
      lose(2, 2)
      lose(1, 5)
      const names = { player_name: 'Ana', character_name: 'Renamed' }
      store().editInvestigator(1, { ...names, isDead: true, events: [] })
      store().undoLastLoss()
      expect(investigator(1)).toMatchObject({ ...names, sanity: 60, status: 'dead' })

      store().editInvestigator(2, { ...names, isDead: false, events: [{ type: 'sanity_corrected', sanity: 30 }] })
      expect(store().losses).toEqual([])
    })

    it('skips who was removed, and starts over with another investigation', () => {
      store().setInvestigators([row(1), row(2)])
      lose(1, 1)
      lose(2, 2)
      store().removeInvestigator(2)
      store().undoLastLoss()
      expect(investigator(1).sanity).toBe(60)

      lose(1, 1)
      store().setInvestigators([row(1, { sanity: 59 })])
      expect(store()).toMatchObject({ losses: [], lastUndone: null })
    })

    it('saves the restored mind even when the loss was never saved', async () => {
      vi.useFakeTimers()
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        updateInvestigator.mockRejectedValueOnce(new Error('disk full'))
        store().setInvestigators([row(1)])
        lose(1, 5)
        expect(await flushInvestigators()).toBe(false)
        store().undoLastLoss()
        expect(await flushInvestigators()).toBe(true)
        expect(updateInvestigator.mock.lastCall).toMatchObject([1, { status: 'alive', mind: createMind(60) }])
        expect(store().saveError).toBeNull()
      } finally {
        log.mockRestore()
        vi.useRealTimers()
      }
    })
  })

  it('keeps the state when an event has no effect', () => {
    store().setInvestigators([row(1)])
    const before = store()

    store().dispatchSanity(1, { type: 'bout_ended' })
    store().dispatchSanity(99, { type: 'sanity_lost', amount: 3 })

    expect(store()).toBe(before)
  })
})
