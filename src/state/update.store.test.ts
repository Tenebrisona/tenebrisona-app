import { beforeEach, expect, it, vi } from 'vitest'
import type { UpdateState } from '../shared/types/ipc'
import { useUpdateStore } from './update.store'

let send: (state: UpdateState) => void
const stop = vi.fn()
const getUpdateState = vi.fn<() => Promise<UpdateState>>()
vi.stubGlobal('window', { api: { getUpdateState, onUpdateState: (listener: typeof send) => { send = listener; return stop } } })

beforeEach(() => useUpdateStore.setState({ update: { status: 'idle' } }))

it('starts with what is already known, and follows the news', async () => {
  getUpdateState.mockResolvedValueOnce({ status: 'ready', version: '0.4.0' })
  expect(useUpdateStore.getState().follow()).toBe(stop)
  await vi.waitFor(() => expect(useUpdateStore.getState().update).toEqual({ status: 'ready', version: '0.4.0' }))
  send({ status: 'up_to_date' })
  expect(useUpdateStore.getState().update).toEqual({ status: 'up_to_date' })
})

it('does not go back to an old answer', async () => {
  getUpdateState.mockResolvedValueOnce({ status: 'checking' })
  useUpdateStore.getState().follow()
  send({ status: 'up_to_date' })
  await Promise.resolve()
  expect(useUpdateStore.getState().update).toEqual({ status: 'up_to_date' })
})
