import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const updateInvestigation = vi.fn<(id: number, data: { notes: string }) => Promise<void>>()
vi.stubGlobal('window', { api: { updateInvestigation } })
const { useNotesStore } = await import('./notes.store')
const { write, flush, forget } = useNotesStore.getState()
const saved = () => updateInvestigation.mock.calls.map(([id, { notes }]) => [id, notes])

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  updateInvestigation.mockReset().mockResolvedValue()
  useNotesStore.setState({ drafts: {}, hasSaveError: false })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('saves after a pause in the typing', async () => {
  write(1, 'O')
  write(1, 'O farol')
  expect(saved()).toEqual([])
  await vi.advanceTimersByTimeAsync(800)
  expect(saved()).toEqual([[1, 'O farol']])
  expect(useNotesStore.getState().drafts).toEqual({})
})

it('saves what was written during a save too', async () => {
  updateInvestigation.mockImplementationOnce(async () => write(1, 'novo'))
  write(1, 'velho')
  expect(await flush()).toBe(true)
  expect(saved()).toEqual([[1, 'velho'], [1, 'novo']])
})

it('keeps what failed and tries again', async () => {
  updateInvestigation.mockRejectedValueOnce(new Error('disk full'))
  write(1, 'O farol')
  expect(await flush()).toBe(false)
  expect(useNotesStore.getState()).toMatchObject({ drafts: { 1: 'O farol' }, hasSaveError: true })
  await vi.advanceTimersByTimeAsync(5000)
  expect(useNotesStore.getState()).toMatchObject({ drafts: {}, hasSaveError: false })
})

it('forgets an investigation that was deleted, even during the save', async () => {
  updateInvestigation.mockImplementationOnce(async () => {
    forget(1)
    throw new Error('investigation 1 not found')
  })
  write(1, 'O farol')
  expect(await flush()).toBe(true)
  expect(saved()).toHaveLength(1)
})
