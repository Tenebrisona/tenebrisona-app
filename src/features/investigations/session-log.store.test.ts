import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionLogInput } from '../../shared/types/ipc'
import { useSessionLogStore } from './session-log.store'

let saved: SessionLogInput[]
const logEvent = vi.fn(async (batch: SessionLogInput[]) => void saved.push(...batch))
const store = () => useSessionLogStore.getState()

beforeEach(() => {
  saved = []
  vi.useFakeTimers({ now: new Date('2026-12-22T20:00:00.000Z') })
  vi.stubGlobal('window', { api: { logEvent } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  logEvent.mockClear()
})

afterEach(async () => {
  await store().flush()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('session log store', () => {
  it('sends the time of each event, not the time of the batch', async () => {
    for (let i = 0; i < 8; i++) {
      store().addEntry(1, 'sfx_fired', { i })
      vi.advanceTimersByTime(60_000)
    }
    await store().flush()
    expect(saved.map((entry) => entry.timestamp)).toEqual(
      Array.from({ length: 8 }, (_, i) => `2026-12-22T20:0${i}:00.000Z`)
    )
  })

  it('takes the time of a click whose sound was slow to load', async () => {
    const askedAt = new Date()
    vi.advanceTimersByTime(700)
    store().addEntry(1, 'track_played', {}, askedAt)
    await store().flush()
    expect(saved[0].timestamp).toBe('2026-12-22T20:00:00.000Z')
  })

  it('saves by itself soon after an event, and the ones of the same moment go together', async () => {
    store().addEntry(1, 'sanity_change')
    await vi.advanceTimersByTimeAsync(1000)
    store().addEntry(1, 'madness_triggered')
    expect(logEvent).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(saved.map((entry) => entry.event_type)).toEqual(['sanity_change', 'madness_triggered'])
    expect(logEvent).toHaveBeenCalledTimes(1)

    store().addEntry(1, 'session_end')
    await vi.advanceTimersByTimeAsync(2000)
    expect(saved).toHaveLength(3)
  })

  it('saves by itself at 10 events, without repeating any', async () => {
    for (let i = 0; i < 23; i++) store().addEntry(1, 'sfx_fired', { i })
    await store().flush()
    await store().flush()
    expect(saved.map((entry) => JSON.parse(entry.payload_json!).i)).toEqual(Array.from({ length: 23 }, (_, i) => i))
  })

  it('keeps a batch that failed and saves it on the next attempt', async () => {
    logEvent.mockRejectedValueOnce(new Error('disk full'))
    store().addEntry(1, 'session_start')
    expect(await store().flush()).toBe(false)
    expect(store()).toMatchObject({ pending: [{ event_type: 'session_start' }], saveError: expect.any(Function) })

    store().addEntry(1, 'session_end')
    await vi.advanceTimersByTimeAsync(1000)
    expect(saved.map((entry) => entry.event_type)).toEqual(['session_start', 'session_end'])
    expect(store()).toMatchObject({ pending: [], saveError: null })
  })

  it('forgets a deleted investigation, so that it does not block the others', async () => {
    logEvent.mockRejectedValueOnce(new Error('FOREIGN KEY constraint failed'))
    store().addEntry(1, 'session_start')
    store().addEntry(2, 'session_start')
    await store().flush()
    store().forget(1)
    expect(await store().flush()).toBe(true)
    expect(saved.map((entry) => entry.investigation_id)).toEqual([2])
  })

  it('does not lose events added while a batch is being saved', async () => {
    store().addEntry(1, 'session_start')
    const saving = store().flush()
    store().addEntry(1, 'session_end')
    expect(await saving).toBe(true)
    expect(saved).toHaveLength(2)
  })
})
