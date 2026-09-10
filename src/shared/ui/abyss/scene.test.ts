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
    vi.advanceTimersByTime(1000 / 60)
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
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  vi.stubGlobal('window', { ...target, innerWidth: 800, innerHeight: 600, setTimeout, clearTimeout })
  vi.stubGlobal('document', { ...target, hidden: false, documentElement: target })
  vi.stubGlobal('requestAnimationFrame', (callback: (now: number) => void) => {
    requests.set(nextId, callback)
    return nextId++
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => requests.delete(id))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('ends the opening once, after nine seconds', () => {
  const { onIntroEnd } = attach(new Scene())
  play(8.5)
  expect(onIntroEnd).not.toHaveBeenCalled()
  play(3)
  expect(onIntroEnd).toHaveBeenCalledTimes(1)
})

it('hurries to the end when skipped, and has a short version', () => {
  const skipped = new Scene()
  const { onIntroEnd } = attach(skipped)
  play(0.5)
  skipped.skipIntro()
  play(1.2)
  expect(onIntroEnd).toHaveBeenCalledTimes(1)

  const quick = attach(new Scene({ isQuick: true }))
  play(1.2)
  expect(quick.onIntroEnd).toHaveBeenCalledTimes(1)
})

it('shows the settled picture without any loop when motion is reduced', () => {
  const scene = new Scene()
  const { onIntroEnd } = attach(scene, true)
  expect(onIntroEnd).toHaveBeenCalledTimes(1)
  expect(scene.frame.intro).toMatchObject({ corona: 1, title: 1, dock: 1, iris: 0 })
  expect(requests.size + listeners.size).toBe(0)
})

it('rests as soon as it is covered, and goes on once the panel has left', () => {
  const scene = new Scene({ isQuick: true })
  const { detach } = attach(scene)
  play(2)
  scene.setCovered(true)
  expect(requests.size).toBe(0)

  scene.setCovered(false)
  play(0.5)
  expect(requests.size, 'still while the screens change').toBe(0)
  play(0.2)
  expect(requests.size).toBe(1)

  scene.setCovered(true)
  scene.setCovered(false)
  play(0.3)
  scene.setCovered(true)
  play(1)
  expect(requests.size, 'covered again on the way back').toBe(0)

  scene.setCovered(false)
  detach()
  play(1)
  expect(requests.size).toBe(0)
})

it('finishes the opening even when it is covered in the middle of it', () => {
  const scene = new Scene({ isQuick: true })
  const { onIntroEnd } = attach(scene)
  play(0.3)
  scene.setCovered(true)
  play(2)
  expect(onIntroEnd).toHaveBeenCalledOnce()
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
  play(2.1)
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

it('opens its eye for an option that is pointed, looks at it, and closes again', () => {
  const scene = new Scene({ isQuick: true })
  attach(scene)
  play(4)
  expect(scene.frame.lid).toBeLessThan(0.05)

  // The option is in the bottom left corner, and the pointer never moved
  scene.setMood('lantern')
  scene.lookAt({ x: 0, y: 600 })
  play(3)
  const { frame } = scene
  expect(frame.lid).toBeGreaterThan(0.6)
  expect(frame.lid).toBeLessThan(1)
  expect(frame.iris).toBeGreaterThan(0.7)
  expect(frame.pupil, 'a slit').toBe(0)
  expect(Math.abs(frame.gaze.x + 1)).toBeLessThan(0.1)
  expect(Math.abs(frame.gaze.y - 1)).toBeLessThan(0.1)

  scene.setMood('calm')
  scene.lookAt(null)
  play(4)
  expect(frame.lid).toBeLessThan(0.05)
  expect(Math.abs(frame.gaze.x)).toBeLessThan(0.1)
})

it('goes straight to the eclipse when skipped with the eye open', () => {
  const scene = new Scene()
  attach(scene)
  play(3.6)
  expect(scene.frame.iris).toBeGreaterThan(0.5)
  scene.skipIntro()
  const seen: number[] = []
  scene.subscribe(({ iris }) => seen.push(iris))
  seen.length = 0
  play(0.5)
  expect(Math.max(...seen)).toBeLessThan(0.05)
})

it('bends the space where the free background is clicked, and nowhere else', () => {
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
  expect(pulses()[0]).toMatchObject({ age: 0 })
  // 800x600, in heights of the window from the center of the eclipse
  expect(pulses()[0].x).toBeCloseTo(0.667)
  expect(pulses()[0].y).toBeCloseTo(-0.14)

  scene.setCovered(true)
  click()
  expect(pulses(), 'under a module').toHaveLength(1)
  detach()
  expect(listeners.size).toBe(0)
})

it('never shows the eye in a hurried opening, and opens it later, by itself and with an option', () => {
  const scene = new Scene({ isQuick: true })
  attach(scene)
  play(0.5)
  expect(scene.frame.intro.iris).toBe(0)
  play(4)
  expect(scene.frame.iris).toBeLessThan(0.01)
  scene.setMood('depths')
  play(4)
  expect(scene.frame.iris).toBeGreaterThan(0.4)
  scene.setMood('calm')
  let widest = 0
  for (let i = 0; i < 40; i++) {
    play(1)
    if (i > 5) widest = Math.max(widest, scene.frame.iris)
  }
  expect(widest).toBeGreaterThan(0.6)
})

it('follows the level of the music', () => {
  const scene = new Scene({ isQuick: true })
  attach(scene)
  scene.setPulse(() => 0.8)
  play(1)
  expect(scene.frame.pulse).toBeCloseTo(0.8)
  scene.setPulse(() => 0)
  play(1)
  expect(scene.frame.pulse).toBeCloseTo(0)
})
