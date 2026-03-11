/** The opening, as a pure function of time. Every value goes from 0 to 1 unless noted. */
export const INTRO_SECONDS = 3.1
/** Used when the opening was already seen since the app started, such as after a reload. */
export const QUICK_INTRO_SECONDS = 0.6

export interface IntroPose {
  /** How far the ink has spread from the center. */
  ink: number
  /** Extra speed of the fluid, from 1 down to 0. */
  turbulence: number
  zoom: number
  title: number
  /** Position of the single highlight that crosses the title. */
  gleam: number
  dock: number
  dockItems: [number, number, number]
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const span = (t: number, start: number, end: number) => clamp01((t - start) / (end - start))
const easeOut = (x: number) => 1 - (1 - x) ** 3
const easeInOut = (x: number) => x * x * (3 - 2 * x)

export function introPose(t: number): IntroPose {
  return {
    ink: easeInOut(span(t, 0.1, 2.3)),
    turbulence: 1 - easeOut(span(t, 0, INTRO_SECONDS)),
    zoom: easeOut(span(t, 0, INTRO_SECONDS)),
    title: easeInOut(span(t, 0.65, 2.2)),
    gleam: easeInOut(span(t, 1.75, INTRO_SECONDS)),
    dock: easeOut(span(t, 1.95, 2.5)),
    dockItems: [
      easeOut(span(t, 2.15, 2.65)),
      easeOut(span(t, 2.27, 2.77)),
      easeOut(span(t, 2.39, 2.89))
    ]
  }
}
