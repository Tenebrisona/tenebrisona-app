import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createFrameLoop } from './frame-loop'

const listeners = new Set<() => void>()
const page = {
  hidden: false,
  addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
  removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener)
}
let requests = new Map<number, (now: number) => void>()
let nextId = 1

const frame = (now: number) => {
  const pending = [...requests.values()]
  requests = new Map()
  pending.forEach((callback) => callback(now))
}
const setHidden = (hidden: boolean) => {
  page.hidden = hidden
  listeners.forEach((listener) => listener())
}

beforeEach(() => {
  listeners.clear()
  requests = new Map()
  page.hidden = false
  vi.stubGlobal('document', page)
  vi.stubGlobal('requestAnimationFrame', (callback: (now: number) => void) => {
    requests.set(nextId, callback)
    return nextId++
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => requests.delete(id))
})
afterEach(() => vi.unstubAllGlobals())

it('reports real intervals and caps the step after a stall', () => {
  const onFrame = vi.fn()
  createFrameLoop(onFrame).start()
  frame(1000)
  frame(1007)
  frame(3007)
  expect(onFrame.mock.calls).toEqual([[0, 0], [0.007, 7], [0.05, 2000]])
})

it('rests while the window is hidden and does not count that time', () => {
  const onFrame = vi.fn()
  createFrameLoop(onFrame).start()
  frame(1000)
  setHidden(true)
  expect(requests.size).toBe(0)
  setHidden(false)
  frame(90000)
  expect(onFrame).toHaveBeenLastCalledWith(0, 0)
})

it('leaves nothing behind when it stops, even from inside a frame', () => {
  const loop = createFrameLoop(() => loop.stop())
  loop.start()
  loop.start()
  expect(requests.size).toBe(1)
  frame(1000)
  expect(requests.size).toBe(0)
  expect(listeners.size).toBe(0)
})
