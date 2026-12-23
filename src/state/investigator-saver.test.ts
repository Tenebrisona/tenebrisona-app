import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Investigator } from '../shared/types/investigation.types'
import { createInvestigatorSaver } from './investigator-saver'

const version = (id: number, sanity: number) => ({ id, sanity, character_name: `P${id}` }) as Investigator
const save = vi.fn<(investigator: Investigator) => Promise<void>>()
const onError = vi.fn<(message: string | null) => void>()
const saved = () => save.mock.calls.map(([{ id, sanity }]) => [id, sanity])

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  save.mockReset().mockResolvedValue()
  onError.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('saves at once, and only the newest of the changes made meanwhile', async () => {
  const saver = createInvestigatorSaver({ save, onError })
  saver.push(version(1, 80))
  expect(saved()).toEqual([[1, 80]])
  saver.push(version(1, 75))
  saver.push(version(1, 70))
  expect(await saver.flush()).toBe(true)
  expect(saved()).toEqual([[1, 80], [1, 70]])
})

it('keeps a change that failed and tries again', async () => {
  save.mockRejectedValueOnce(new Error('disk full'))
  const saver = createInvestigatorSaver({ save, onError })
  saver.push(version(1, 80))
  expect(await saver.flush()).toBe(false)
  expect(onError).toHaveBeenLastCalledWith(expect.stringContaining('ainda não foi salva'))
  await vi.advanceTimersByTimeAsync(1000)
  expect(saved()).toEqual([[1, 80], [1, 80]])
  expect(onError).toHaveBeenLastCalledWith(null)
})

it('tells when the investigator no longer exists, and goes on with the others', async () => {
  save.mockRejectedValueOnce(new Error('investigator 1 not found'))
  const saver = createInvestigatorSaver({ save, onError })
  saver.push(version(1, 80))
  saver.push(version(2, 50))
  expect(await saver.flush()).toBe(true)
  expect(saved()).toEqual([[1, 80], [2, 50]])
  expect(onError).toHaveBeenLastCalledWith(expect.stringContaining('P1 não existe mais'))
})

it('forgets a deleted investigator', async () => {
  save.mockRejectedValue(new Error('disk full'))
  const saver = createInvestigatorSaver({ save, onError })
  saver.push(version(1, 80))
  await saver.flush()
  saver.forget(1)
  expect(await saver.flush()).toBe(true)
  expect(save).toHaveBeenCalledTimes(1)
})
