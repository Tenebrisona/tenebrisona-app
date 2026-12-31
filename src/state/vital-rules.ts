import { MAX_HELD_ROUNDS } from '../shared/types/vital.types'
import type { Mind } from '../shared/types/sanity.types'
import type { Vital, VitalEvent } from '../shared/types/vital.types'
import { canLoseSanity } from './sanity-rules'

export const WELL: Vital = { vital: 'well', held_rounds: 0 }

/** Keeper Rulebook, 0 hit points with a major wound. Gives the same object when nothing changes, and null at the death. */
export function vitalReducer(now: Vital, event: VitalEvent): Vital | null {
  switch (event.type) {
    case 'fell':
      return now.vital === 'dying' ? now : { vital: 'dying', held_rounds: 0 }
    case 'con_passed':
      return now.vital === 'dying' ? { ...now, held_rounds: Math.min(MAX_HELD_ROUNDS, now.held_rounds + 1) } : now
    case 'con_failed':
      if (now.vital === 'dying') return null
      return now.vital === 'stable' ? { vital: 'dying', held_rounds: 0 } : now
    case 'first_aid':
      return now.vital === 'dying' ? { vital: 'stable', held_rounds: 0 } : now
    case 'medicine':
      return now.vital === 'stable' ? WELL : now
    case 'cleared':
      return now.vital === 'well' ? now : WELL
  }
}

/** Who is dying is unconscious, and sees no horror. Once stabilized, they may wake up and lose Sanity again. */
export function canBeShaken({ mind, vital }: { mind: Mind; vital: Vital['vital'] }): boolean {
  return vital !== 'dying' && canLoseSanity(mind)
}

/** The heart of who is dying: it races at first, and each round held costs some of it. */
export function heartOf(heldRounds: number): { bpm: number; strength: number } {
  return { bpm: Math.max(36, 104 - 12 * heldRounds), strength: Math.max(0.4, 0.9 ** heldRounds) }
}
