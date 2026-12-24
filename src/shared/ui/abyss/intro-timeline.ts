/**
 * The opening, as a pure function of time: a fall between the stars, something huge that
 * hides them, an eye that opens in it, and the pupil that grows until it is an eclipse.
 * Every value goes from 0 to 1 unless noted.
 */
export const INTRO_SECONDS = 9
/** From here on there is only the eclipse. A hurried opening starts here, and the eye never opens in a flash. */
export const ECLIPSE_AT = 5.3
/** How long the rest takes when the opening is hurried by a click or was already seen, as after a reload. */
export const HURRIED_SECONDS = 1

export interface IntroPose {
  stars: number
  /** Speed of the fall, from 1 down to 0. */
  fall: number
  /** The clouds between the stars. */
  haze: number
  epigraph: number
  /** The eyelids, from a closed line to the whole circle. */
  lid: number
  /** The iris. Comes and goes. */
  iris: number
  /** Where the eye looks, from -1 to 1. */
  gaze: number
  /** The light around the eclipse. */
  corona: number
  arms: number
  /** The ring of light that leaves the eclipse as it forms. */
  shock: number
  title: number
  /** Position of the single highlight that crosses the title. */
  gleam: number
  dock: number
  dockItems: [number, number, number, number]
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
const span = (t: number, start: number, end: number) => clamp01((t - start) / (end - start))
const easeOut = (x: number) => 1 - (1 - x) ** 3
const easeInOut = (x: number) => x * x * (3 - 2 * x)
const ramp = (t: number, start: number, end: number) => easeInOut(span(t, start, end))

export function introPose(t: number): IntroPose {
  return {
    stars: ramp(t, 0.2, 2.2),
    fall: 1 - ramp(t, 1.6, ECLIPSE_AT),
    haze: ramp(t, 1.4, 4.6),
    epigraph: ramp(t, 0.5, 1.3) * (1 - ramp(t, 2.3, 2.9)),
    lid: ramp(t, 3, 4.1),
    iris: ramp(t, 2.9, 3.4) * (1 - ramp(t, 4.7, ECLIPSE_AT)),
    gaze: -0.9 * ramp(t, 3.7, 3.95) + 1.6 * ramp(t, 4.15, 4.4) - 0.7 * ramp(t, 4.55, 4.8),
    corona: easeOut(span(t, ECLIPSE_AT - 0.2, 6.4)),
    arms: easeOut(span(t, ECLIPSE_AT, 8.6)),
    shock: easeOut(span(t, ECLIPSE_AT, 7.4)),
    title: ramp(t, 5.7, 7.5),
    gleam: ramp(t, 7.1, INTRO_SECONDS),
    dock: easeOut(span(t, 7.3, 7.9)),
    dockItems: [0, 1, 2, 3].map((i) => easeOut(span(t, 7.4 + i * 0.17, 8.3 + i * 0.17))) as IntroPose['dockItems']
  }
}
