import { expect, it, vi } from 'vitest'

const { on, quit } = vi.hoisted(() => ({ on: vi.fn(), quit: vi.fn() }))
vi.mock('electron', () => ({ app: { on, quit } }))
const { finishBeforeQuit } = await import('./quit-tasks.js')

it('waits for every task, up to the limit of each, and then quits once', async () => {
  vi.useFakeTimers()
  let end!: () => void
  finishBeforeQuit(() => new Promise<void>((resolve) => { end = resolve }), 1500)
  finishBeforeQuit(() => new Promise(() => {}), 4000)
  finishBeforeQuit(() => null, 9000)
  finishBeforeQuit(() => Promise.reject(new Error('x')), 9000)
  expect(on).toHaveBeenCalledTimes(1)
  const quitting = on.mock.lastCall![1] as (event: { preventDefault: () => void }) => void
  const event = { preventDefault: vi.fn() }
  quitting(event)
  expect(event.preventDefault).toHaveBeenCalledTimes(1)
  end()
  await vi.advanceTimersByTimeAsync(3900)
  expect(quit).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(200)
  expect(quit).toHaveBeenCalledTimes(1)
  quitting(event)
  expect(event.preventDefault).toHaveBeenCalledTimes(1)
  vi.useRealTimers()
})
