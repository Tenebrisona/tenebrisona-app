import { createFrameLoop } from './frame-loop'
import { INTRO_SECONDS, QUICK_INTRO_SECONDS, introPose } from './intro-timeline'
import type { IntroPose } from './intro-timeline'

export type Rgb = [number, number, number]
export type Mood = 'calm' | 'lantern' | 'depths' | 'ember'

interface Palette {
  dark: Rgb
  light: Rgb
  mid: Rgb
  /** Pace of the fluid, relative to `calm`. */
  pace: number
}

const PALETTES: Record<Mood, Palette> = {
  calm: { dark: [13, 27, 30], light: [192, 160, 128], mid: [47, 79, 79], pace: 1 },
  lantern: { dark: [18, 26, 26], light: [212, 163, 106], mid: [61, 74, 66], pace: 1.15 },
  depths: { dark: [9, 27, 28], light: [160, 164, 132], mid: [33, 82, 75], pace: 1 },
  ember: { dark: [15, 24, 27], light: [160, 131, 104], mid: [52, 69, 70], pace: 0.6 }
}

/** A ripple left by the pointer, in fluid coordinates (0 at the center, y up). */
export interface Ripple {
  x: number
  y: number
  age: number
  strength: number
}

export const RIPPLE_COUNT = 6
const RIPPLE_LIFETIME = 5
const RIPPLE_SPACING_SECONDS = 0.35
const RIPPLE_SPACING_DISTANCE = 0.05
/** A click on the oil pushes it much harder than the pointer, whose ripples go up to 1. */
export const PULSE_STRENGTH = 2.6
/** What answers a click by itself, or is text over the scene. */
const NOT_BACKGROUND = 'button, a, input, select, textarea, label, summary, nav, section, dialog'
const SKIP_RATE = 9
/** The scene goes on for a moment while the panel comes in over it. */
const COVER_SECONDS = 1

/** What every layer draws from. The same object is reused in all frames. */
export interface SceneFrame {
  dt: number
  time: number
  /** Clock of the fluid, which runs faster while it is turbulent. */
  flow: number
  intro: IntroPose
  /** Eased pointer, from -1 to 1 on each axis (y down). */
  pointer: { x: number; y: number }
  /** Pointer in fluid coordinates and the drag it exerts there. */
  drag: { x: number; y: number; vx: number; vy: number }
  ripples: Ripple[]
  palette: Palette
  /** 0 to 1: how much the scene concentrates on a highlighted option. */
  focus: number
}

interface SceneCallbacks {
  onIntroEnd: () => void
  /** Real frames per second, once a second, only while the scene is in full view. */
  onFps: (fps: number) => void
}

type FrameListener = (frame: SceneFrame) => void

const approach = (from: number, to: number, dt: number, seconds: number) =>
  to + (from - to) * Math.exp(-dt / seconds)

/** From the window (-1 to 1, y down) to fluid coordinates, divided by the diagonal as in the shader. */
const toFluid = ({ x, y }: { x: number; y: number }) => {
  const diagonal = Math.hypot(window.innerWidth, window.innerHeight)
  return { x: (x * window.innerWidth) / 2 / diagonal, y: (-y * window.innerHeight) / 2 / diagonal }
}

const clonePalette = (p: Palette): Palette => ({ dark: [...p.dark], light: [...p.light], mid: [...p.mid], pace: p.pace })

/**
 * The state of the abyss: one clock for the opening, the fluid, the dust and the
 * title, so they never disagree. It holds no DOM of its own.
 */
export class Scene {
  readonly frame: SceneFrame = {
    dt: 0,
    time: 0,
    flow: 0,
    intro: introPose(0),
    pointer: { x: 0, y: 0 },
    drag: { x: 0, y: 0, vx: 0, vy: 0 },
    ripples: Array.from({ length: RIPPLE_COUNT }, () => ({ x: 0, y: 0, age: RIPPLE_LIFETIME, strength: 0 })),
    palette: clonePalette(PALETTES.calm),
    focus: 0
  }

  private readonly listeners = new Set<FrameListener>()
  private readonly loop = createFrameLoop((dt, interval) => this.step(dt, interval))
  private mood: Mood = 'calm'
  private target = { x: 0, y: 0 }
  private introTime = 0
  private introRate: number
  private isIntroDone = false
  private isAttached = false
  /** Seconds since something covered the scene; null while it is visible. */
  private coveredFor: number | null = null
  private framesSeen = 0
  private lastRipple = { x: 0, y: 0, time: 0 }
  private fpsWindow = { frames: 0, elapsed: 0 }

  private callbacks: SceneCallbacks = { onIntroEnd: () => {}, onFps: () => {} }

  constructor({ isQuick = false } = {}) {
    this.introRate = isQuick ? INTRO_SECONDS / QUICK_INTRO_SECONDS : 1
  }

  /** Starts listening and drawing. Returns the function that undoes it. */
  attach({ isReduced, ...callbacks }: SceneCallbacks & { isReduced: boolean }): () => void {
    this.callbacks = callbacks
    if (isReduced) {
      this.settle()
      return () => {}
    }
    this.fpsWindow = { frames: 0, elapsed: 0 }
    window.addEventListener('pointermove', this.handlePointerMove)
    window.addEventListener('pointerdown', this.handlePointerDown)
    document.documentElement.addEventListener('pointerleave', this.handlePointerLeave)
    this.isAttached = true
    if (!this.isResting()) this.loop.start()
    return () => {
      this.isAttached = false
      this.loop.stop()
      window.removeEventListener('pointermove', this.handlePointerMove)
      window.removeEventListener('pointerdown', this.handlePointerDown)
      document.documentElement.removeEventListener('pointerleave', this.handlePointerLeave)
    }
  }

  /** The listener gets the current frame at once, so a still scene is drawn too. */
  subscribe(listener: FrameListener): () => void {
    this.listeners.add(listener)
    listener(this.frame)
    return () => this.listeners.delete(listener)
  }

  /** Stops drawing while the scene is covered, to leave the GPU and the CPU free. */
  setCovered(isCovered: boolean): void {
    if (isCovered) {
      this.coveredFor ??= 0
      return
    }
    this.coveredFor = null
    if (this.isAttached) this.loop.start()
  }

  private isResting(): boolean {
    return this.isIntroDone && this.coveredFor !== null && this.coveredFor >= COVER_SECONDS
  }

  setMood(mood: Mood): void {
    this.mood = mood
  }

  skipIntro(): void {
    this.introRate = Math.max(this.introRate, SKIP_RATE)
  }

  /** Jumps to the resting picture and draws it once. */
  private settle(): void {
    const { frame } = this
    this.introTime = INTRO_SECONDS
    frame.intro = introPose(INTRO_SECONDS)
    frame.dt = 0
    frame.focus = 0
    frame.pointer.x = frame.pointer.y = 0
    frame.palette = clonePalette(PALETTES.calm)
    if (frame.flow === 0) frame.flow = 14
    for (const ripple of frame.ripples) ripple.strength = 0
    frame.drag.vx = frame.drag.vy = 0
    this.finishIntro()
    this.emit()
  }

  private finishIntro(): void {
    if (this.isIntroDone) return
    this.isIntroDone = true
    this.callbacks.onIntroEnd()
  }

  private emit(): void {
    for (const listener of this.listeners) listener(this.frame)
  }

  private step(dt: number, interval: number): void {
    const { frame } = this
    frame.dt = dt
    frame.time += dt
    this.measureFps(interval)

    // The first frames compile the shader and show the window: the opening waits for them
    this.framesSeen++
    if (!this.isIntroDone && this.framesSeen > 2) {
      this.introTime += dt * this.introRate
      frame.intro = introPose(this.introTime)
    }

    this.stepPalette(dt)
    this.stepPointer(dt)
    frame.flow += dt * frame.palette.pace * (1 + 7 * frame.intro.turbulence)
    this.emit()
    if (this.introTime >= INTRO_SECONDS) this.finishIntro()

    if (this.coveredFor !== null) this.coveredFor += dt
    if (this.isResting()) this.loop.stop()
  }

  private stepPalette(dt: number): void {
    const { palette } = this.frame
    const goal = PALETTES[this.mood]
    for (const key of ['dark', 'light', 'mid'] as const) {
      for (let i = 0; i < 3; i++) palette[key][i] = approach(palette[key][i], goal[key][i], dt, 0.55)
    }
    palette.pace = approach(palette.pace, goal.pace, dt, 0.8)
    this.frame.focus = approach(this.frame.focus, this.mood === 'calm' ? 0 : 1, dt, 0.35)
  }

  private stepPointer(dt: number): void {
    const { pointer, drag, ripples, time } = this.frame
    pointer.x = approach(pointer.x, this.target.x, dt, 0.4)
    pointer.y = approach(pointer.y, this.target.y, dt, 0.4)

    const { x, y } = toFluid(this.target)
    const previousX = drag.x
    const previousY = drag.y
    drag.x = approach(drag.x, x, dt, 0.18)
    drag.y = approach(drag.y, y, dt, 0.18)
    if (dt > 0) {
      drag.vx = approach(drag.vx, (drag.x - previousX) / dt, dt, 0.45)
      drag.vy = approach(drag.vy, (drag.y - previousY) / dt, dt, 0.45)
    }

    for (const ripple of ripples) ripple.age += dt
    const distance = Math.hypot(x - this.lastRipple.x, y - this.lastRipple.y)
    if (distance > RIPPLE_SPACING_DISTANCE && time - this.lastRipple.time > RIPPLE_SPACING_SECONDS) {
      this.lastRipple = { x, y, time }
      this.addRipple(x, y, Math.min(1, 0.4 + distance * 4))
    }
  }

  private addRipple(x: number, y: number, strength: number): void {
    const oldest = this.frame.ripples.reduce((a, b) => (b.age > a.age ? b : a))
    Object.assign(oldest, { x, y, age: 0, strength })
  }

  private measureFps(interval: number): void {
    const { fpsWindow } = this
    // The opening compiles the shader, and a module coming in competes for the frame
    if (interval === 0 || !this.isIntroDone || this.coveredFor !== null) {
      this.fpsWindow = { frames: 0, elapsed: 0 }
      return
    }
    fpsWindow.frames++
    fpsWindow.elapsed += interval
    if (fpsWindow.elapsed < 1000) return
    this.callbacks.onFps(Math.round((fpsWindow.frames * 1000) / fpsWindow.elapsed))
    this.fpsWindow = { frames: 0, elapsed: 0 }
  }

  private handlePointerMove = (e: PointerEvent) => {
    this.target.x = (e.clientX / window.innerWidth) * 2 - 1
    this.target.y = (e.clientY / window.innerHeight) * 2 - 1
  }

  /** During the opening, a click only hurries it. */
  private handlePointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || !this.isIntroDone || this.coveredFor !== null) return
    if ((e.target as Element | null)?.closest?.(NOT_BACKGROUND)) return
    this.handlePointerMove(e)
    const { x, y } = toFluid(this.target)
    this.addRipple(x, y, PULSE_STRENGTH)
  }

  private handlePointerLeave = () => {
    this.target.x = 0
    this.target.y = 0
  }
}
