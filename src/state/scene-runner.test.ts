import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneStep, SequentialScene } from '../shared/types/investigation.types'
import { createSceneRunner } from './scene-runner'
import type { StepTiming } from './scene-runner'

const scene = (id: number, ...delays: number[]): SequentialScene => ({
  id, investigation_id: 1, name: `Cena ${id}`, notes: '', show_in_live: 1, position: 0, kind: 'sequential',
  steps: delays.map((delay_ms, i) => ({ kind: 'effect', asset_id: id * 10 + i, delay_ms }))
})

function setUp(prepare: () => Promise<void> = async () => {}) {
  const performed: { step: SceneStep; at: number; signal: AbortSignal }[] = []
  const onChange = vi.fn()
  const onStart = vi.fn()
  const onCancel = vi.fn()
  const perform = vi.fn((step: SceneStep, timing: StepTiming) => void performed.push({ step, ...timing }))
  const runner = createSceneRunner({ now: () => Date.now() / 1000, prepare, perform, onChange, onStart, onCancel })
  const ids = () => performed.map(({ step }) => 'asset_id' in step && step.asset_id)
  return { runner, performed, perform, ids, onChange, onStart, onCancel }
}

beforeEach(() => void vi.useFakeTimers({ now: 5000 }))
afterEach(() => void vi.useRealTimers())

it('performs each step with its exact time, and ends by itself', async () => {
  const { runner, performed, ids, onChange, onCancel } = setUp()
  await runner.start(scene(1, 0, 2000, 500))
  expect(ids()).toEqual([10])
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ run: expect.objectContaining({ next: 1 }) }))
  await vi.advanceTimersByTimeAsync(3000)
  expect(performed.map(({ at }) => at)).toEqual([5, 7, 7.5])
  expect(onChange).toHaveBeenLastCalledWith(null)
  runner.cancel()
  expect(onCancel).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it('leaves the remaining steps out when it is canceled', async () => {
  const { runner, performed, ids, onChange, onCancel } = setUp()
  await runner.start(scene(1, 0, 1000, 1000))
  await vi.advanceTimersByTimeAsync(1500)
  runner.cancel()
  expect(performed[1].signal.aborted).toBe(true)
  expect(onChange).toHaveBeenLastCalledWith(null)
  expect(onCancel).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ run: expect.objectContaining({ next: 2, status: 'canceled' }) })
  )
  await vi.advanceTimersByTimeAsync(9000)
  expect(ids()).toEqual([10, 11])
})

it('does not start when it is canceled before the sound is ready', async () => {
  let ready = () => {}
  const { runner, ids } = setUp(() => new Promise((resolve) => { ready = resolve }))
  const starting = runner.start(scene(1, 0))
  runner.cancel()
  ready()
  await starting
  expect(ids()).toEqual([])
})

it('gives up when the sound cannot start', async () => {
  const { runner, ids, onChange } = setUp(() => Promise.reject(new Error('no device')))
  await expect(runner.start(scene(1, 0))).rejects.toThrow('no device')
  expect(onChange).toHaveBeenLastCalledWith(null)
  expect(ids()).toEqual([])
})

it('cancels the scene that is running when another one starts', async () => {
  const { runner, ids, onCancel, onStart } = setUp()
  await runner.start(scene(1, 0, 1000))
  await runner.start(scene(2, 0, 1000))
  await vi.advanceTimersByTimeAsync(5000)
  expect(ids()).toEqual([10, 20, 21])
  expect(onCancel).toHaveBeenCalledOnce()
  expect(onStart).toHaveBeenCalledTimes(2)
})

it('stops at once when a step leads to a cancel', async () => {
  const { runner, perform } = setUp()
  perform.mockImplementationOnce(() => {
    runner.cancel()
    return undefined
  })
  await runner.start(scene(1, 0, 0, 1000))
  await vi.advanceTimersByTimeAsync(5000)
  expect(perform).toHaveBeenCalledOnce()
})

describe('with a cue', () => {
  const door: SequentialScene = {
    ...scene(1), steps: [{ kind: 'effect', asset_id: 10, delay_ms: 0 }, { kind: 'cue', delay_ms: 0 }, { kind: 'effect', asset_id: 11, delay_ms: 2000 }, { kind: 'cue', delay_ms: 0 }]
  }

  it('holds the steps until the GO, and gives them the time of the GO', async () => {
    const { runner, performed, ids, onChange } = setUp()
    runner.go()
    await runner.start(door)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(ids()).toEqual([10])
    expect(vi.getTimerCount()).toBe(0)
    runner.go()
    // It counts once: nothing waits now
    runner.go()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(performed.map(({ at }) => at)).toEqual([5, 67])
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ run: expect.objectContaining({ next: 3, status: 'waiting' }) }))
    runner.go()
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('is canceled like any other, and a late GO does nothing', async () => {
    const { runner, ids, onCancel } = setUp()
    await runner.start(door)
    runner.cancel()
    runner.go()
    await vi.advanceTimersByTimeAsync(9000)
    expect(ids()).toEqual([10])
    expect(onCancel).toHaveBeenCalledOnce()
  })
})
