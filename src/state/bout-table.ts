import { BOUT_KINDS, type BoutKind } from '../shared/types/sanity.types'

export function boutFromRoll(roll: number): BoutKind {
  if (!Number.isInteger(roll) || roll < 1 || roll > BOUT_KINDS.length) {
    throw new RangeError(`Bout roll must be an integer from 1 to 10, got ${roll}`)
  }
  return BOUT_KINDS[roll - 1]
}

/** `random` returns a number in [0, 1), like Math.random. */
export function rollD10(random: () => number = Math.random): number {
  return 1 + Math.floor(random() * 10)
}
