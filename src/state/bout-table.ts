import type { BoutKind } from '../shared/types/sanity.types'

export function boutFromRoll(roll: number): BoutKind {
  throw new Error(`not implemented: ${roll}`)
}

/** `random` returns a number in [0, 1), like Math.random. */
export function rollD10(random: () => number = Math.random): number {
  throw new Error(`not implemented: ${random()}`)
}
