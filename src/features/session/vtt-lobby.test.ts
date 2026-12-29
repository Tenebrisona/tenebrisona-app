import { beforeEach, expect, it, vi } from 'vitest'
import type { InvestigationSummary } from '../../shared/types/investigation.types'
import type { VttIncomingEvent, VttLobby } from '../../shared/types/vtt.types'
import { useInvestigationStore } from '../investigations/investigation.store'
import { followLobby } from './vtt-lobby'

const investigation = (id: number, archived = 0) => ({ id, title: `Caso ${id}`, type: 'oneshot', archived, notes: 'segredo' }) as unknown as InvestigationSummary
const publish = vi.fn<(lobby: VttLobby) => Promise<void>>(async () => {})
let tell: (event: VttIncomingEvent) => void
const onEvent = (listener: (event: VttIncomingEvent) => void) => {
  tell = listener
  return () => {}
}

beforeEach(() => {
  publish.mockClear()
  useInvestigationStore.setState({ investigations: [investigation(1), investigation(2), investigation(3, 1)], activeInvestigation: null })
})

it('tells what can be opened, once for each change, without the archived ones and the notes', () => {
  const stop = followLobby({ publish, onEvent, open: async () => {} })
  const investigations = [{ id: 1, title: 'Caso 1', type: 'oneshot' }, { id: 2, title: 'Caso 2', type: 'oneshot' }]
  expect(publish.mock.calls).toEqual([[{ activeInvestigation: null, investigations }]])
  useInvestigationStore.getState().setFilters({ query: 'x' })
  expect(publish).toHaveBeenCalledTimes(1)
  useInvestigationStore.getState().setActive(investigation(2))
  expect(publish.mock.lastCall).toEqual([{ activeInvestigation: { id: 2, title: 'Caso 2' }, investigations }])
  stop()
  useInvestigationStore.getState().setActive(null)
  expect(publish).toHaveBeenCalledTimes(2)
})

it('opens what the tabletop asks for, one at a time, and goes on after a failure', async () => {
  const log: string[] = []
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
  followLobby({
    publish, onEvent,
    open: async ({ id }) => {
      log.push(`start ${id}`)
      await Promise.resolve()
      if (id === 1) throw new Error('disk')
      log.push(`end ${id}`)
    }
  })
  for (const id of [2, 1, 9, 2]) tell({ type: 'investigation.open', id })
  tell({ type: 'audio.stop_all' })
  await vi.waitFor(() => expect(log).toEqual(['start 2', 'end 2', 'start 1', 'start 2', 'end 2']))
  expect(quiet).toHaveBeenCalledOnce()
  quiet.mockRestore()
})
