import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PULSE_STRENGTH, Scene } from './scene'

let requests = new Map<number, (now: number) => void>()
let nextId = 1
let now = 0
const listeners = new Set<unknown>()
const byType = new Map<string, (event: unknown) => void>()

const target = {
  addEventListener: (type: string, listener: unknown) => {
    listeners.add(listener)
    byType.set(type, listener as (event: unknown) => void)
  },
  removeEventListener: (_type: string, listener: unknown) => listeners.delete(listener)
}

/** Runs frames at 60 Hz until the scene rests or the time is over. */
function play(seconds: number) {
  for (let i = 0; i < seconds * 60; i++) {
    now += 1000 / 60
    const pending = [...requests.values()]
    requests = new Map()
    pending.forEach((callback) => callback(now))
  }
}

function attach(scene: Scene, isReduced = false) {
  const onIntroEnd = vi.fn()
  return { onIntroEnd, detach: scene.attach({ isReduced, onIntroEnd, onFps: () => {} }) }
}

beforeEach(() => {
  requests = new Map()
  listeners.clear()
  now = 1000
  vi.stubGlobal('window', { ...target, innerWidth: 800, innerHeight: 600 })
  vi.stubGlobal('document', { ...target, hidden: false, documentElement: target })
  vi.stubGlobal('requestAnimationFrame', (callback: (now: number) => void) => {
    requests.set(nextId, callback)
    return nextId++
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => requests.delete(id))
})
afterEach(() => vi.unstubAllGlobals())

it('ends the opening once, after about three seconds', () => {
  const { onIntroEnd } = attach(new Scene())
  play(2.8)
  expect(onIntroEnd).not.toHaveBeenCalled()
  play(5)
  expect(onIntroEnd).toHaveBeenCalledTimes(1)
})

it('hurries to the end when skipped, and has a short version', () => {
  const skipped = new Scene()
  const { onIntroEnd } = attach(skipped)
  play(0.5)
  skipped.skipIntro()
  play(0.4)
  expect(onIntroEnd).toHaveBeenCalledTimes(1)

  const quick = attach(new Scene({ isQuick: true }))
  play(0.8)
  expect(quick.onIntroEnd).toHaveBeenCalledTimes(1)
})

it('shows the settled picture without any loop when motion is reduced', () => {
  const scene = new Scene()
  const { onIntroEnd } = attach(scene, true)
  expect(onIntroEnd).toHaveBeenCalledTimes(1)
  expect(scene.frame.intro).toMatchObject({ ink: 1, title: 1, dock: 1 })
  expect(requests.size + listeners.size).toBe(0)
})

it('rests while it is covered and goes on when it is seen again', () => {
  const scene = new Scene({ isQuick: true })
  const { detach } = attach(scene)
  play(2)
  scene.setCovered(true)
  play(0.5)
  expect(requests.size).toBe(1)
  play(1)
  expect(requests.size).toBe(0)
  scene.setCovered(true)
  expect(requests.size).toBe(0)

  scene.setCovered(false)
  expect(requests.size).toBe(1)
  detach()
  scene.setCovered(false)
  expect(requests.size).toBe(0)
})

it('measures the frames only after the opening and while nothing covers it', () => {
  const scene = new Scene({ isQuick: true })
  const onFps = vi.fn()
  scene.attach({ isReduced: false, onIntroEnd: () => {}, onFps })
  play(0.6)
  scene.setCovered(true)
  play(3)
  expect(onFps).not.toHaveBeenCalled()

  scene.setCovered(false)
  play(1.5)
  expect(onFps).toHaveBeenCalledExactlyOnceWith(60)
})

it('can switch between full and reduced while running, and cleans up', () => {
  const scene = new Scene()
  attach(scene).detach()
  const reduced = attach(scene, true)
  reduced.detach()
  const full = attach(scene)
  const flow = scene.frame.flow
  play(1)
  expect(scene.frame.flow).toBeGreaterThan(flow)
  expect(full.onIntroEnd).not.toHaveBeenCalled()
  full.detach()
  expect(requests.size + listeners.size).toBe(0)
})

it('pushes the oil where the free background is clicked, and nowhere else', () => {
  const scene = new Scene({ isQuick: true })
  const { detach } = attach(scene)
  const click = (closest: () => unknown = () => null, button = 0) =>
    byType.get('pointerdown')!({ clientX: 800, clientY: 300, button, target: { closest } })
  const pulses = () => scene.frame.ripples.filter(({ strength }) => strength === PULSE_STRENGTH)

  click()
  expect(pulses(), 'during the opening').toHaveLength(0)
  play(2)
  click(() => ({}))
  click(undefined, 2)
  expect(pulses(), 'on a control, or with another button').toHaveLength(0)

  click()
  expect(pulses()).toHaveLength(1)
  expect(pulses()[0]).toMatchObject({ age: 0, y: -0 })
  // 800x600: half of the width over the diagonal
  expect(pulses()[0].x).toBeCloseTo(0.4)

  scene.setCovered(true)
  click()
  expect(pulses(), 'under a module').toHaveLength(1)
  detach()
  expect(listeners.size).toBe(0)
})
