import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Investigation, Investigator } from '../../shared/types/investigation.types'
import type { InvestigatorData } from '../../shared/types/ipc'
import { useInvestigatorsStore } from '../../state/investigators.store'
import { useVttStore } from '../../state/vtt.store'
import { importStrangers } from './import-party'
import { useInvestigationStore } from './investigation.store'

const people = () => useInvestigatorsStore.getState().investigators
const createInvestigator = vi.fn(async (data: InvestigatorData & { investigation_id: number }) =>
  ({ ...data, id: 10 + createInvestigator.mock.calls.length, sanity: data.mind.sanity, in_session: 1 }) as unknown as Investigator)

beforeEach(() => {
  createInvestigator.mockClear()
  vi.stubGlobal('window', { api: { createInvestigator, updateInvestigator: vi.fn(async () => {}) } })
  useInvestigatorsStore.getState().setInvestigators([])
  useInvestigationStore.setState({ activeInvestigation: { id: 1 } as Investigation })
  useVttStore.setState({ party: [
    { externalId: 'Actor.a', characterName: 'Harvey', sanity: 49, mythos: 3, dayLoss: 11, isIndefinite: true, playerName: 'Ana' },
    { externalId: 'Actor.b', characterName: 'Irene', sanity: 60 }, { externalId: 'Actor.c', characterName: 'Sem ficha' }
  ] })
})
afterEach(() => vi.unstubAllGlobals())

it('creates each one as the sheet has them, and a second request does not repeat anybody', async () => {
  await Promise.all([importStrangers(1), importStrangers(1)])
  await importStrangers(1)
  expect(people().map(({ character_name, external_id }) => [character_name, external_id])).toEqual([['Harvey', 'Actor.a'], ['Irene', 'Actor.b']])
  expect(createInvestigator).toHaveBeenCalledTimes(2)
  expect(createInvestigator.mock.calls[0][0]).toMatchObject({
    investigation_id: 1, player_name: 'Ana', status: 'insane',
    mind: { sanity: 49, mythos: 3, dayStart: 60, dayLoss: 11, phase: { name: 'latent', insanity: { type: 'indefinite' } } }
  })
})

it('stops when another investigation takes the place of this one, and may start again after a failure', async () => {
  createInvestigator.mockImplementationOnce(async (data) => {
    useInvestigationStore.setState({ activeInvestigation: { id: 2 } as Investigation })
    return { ...data, id: 9 } as unknown as Investigator
  })
  await importStrangers(1)
  expect(people()).toEqual([])
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
  createInvestigator.mockRejectedValueOnce(new Error('disk'))
  await importStrangers(2)
  expect(quiet).toHaveBeenCalledOnce()
  await importStrangers(2)
  expect(people()).toHaveLength(2)
  quiet.mockRestore()
})
