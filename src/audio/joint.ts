/** How two sounds that follow each other are joined, in the loops of the session and in the editor. */

const DECLICK_SECONDS = 0.005
/** Samples after a joint that tell how large a step of the sound itself is. */
export const STEP_WINDOW = 64
/** A step up to this many times the natural one is not heard as a click. */
const NATURAL_STEP = 1.5
const STEP_DECAY = 0.98

export const declickLength = (sampleRate: number) => Math.round(DECLICK_SECONDS * sampleRate)

/** The largest step heard lately, one sample later. */
export const followStep = (step: number, change: number) => Math.max(Math.abs(change), step * STEP_DECAY)

/** What is left of the jump `at` samples after the joint. */
export const declickWeight = (at: number, length: number) => (at < length ? (1 - at / length) ** 2 : 0)

/**
 * What to add after the joint, less and less, to turn its jump into a slope. The start of a sound is
 * never faded: a drum keeps its attack. Zero when the step is one that the sound itself makes, as in
 * a file cut to loop. `read` gives the samples after the joint.
 */
export function jumpAt(last: number, step: number, read: (i: number) => number): number {
  let natural = step
  for (let i = 1; i < STEP_WINDOW; i++) natural = Math.max(natural, Math.abs(read(i) - read(i - 1)))
  const jump = last - read(0)
  return Math.abs(jump) > natural * NATURAL_STEP ? jump : 0
}
