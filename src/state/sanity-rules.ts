import type { Mind, SanityEvent } from '../shared/types/sanity.types'

export function maxSanity(mythos: number): number {
  throw new Error(`not implemented: ${mythos}`)
}

export function createMind(sanity: number, mythos = 0): Mind {
  throw new Error(`not implemented: ${sanity} ${mythos}`)
}

export function sanityReducer(mind: Mind, event: SanityEvent): Mind {
  throw new Error(`not implemented: ${mind.phase.name} ${event.type}`)
}

/** False while a bout protects the investigator, and after permanent insanity. */
export function canLoseSanity(mind: Mind): boolean {
  throw new Error(`not implemented: ${mind.phase.name}`)
}

/** Indefinite insanity leaves a sonic scar until it is cured. */
export function hasSonicScar(mind: Mind): boolean {
  throw new Error(`not implemented: ${mind.phase.name}`)
}
