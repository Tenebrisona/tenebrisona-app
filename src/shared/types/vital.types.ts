/** How the body of an investigator holds. Hit points stay on the sheet of paper: the app only knows who is at the edge. */
export const VITAL_STATES = ['well', 'dying', 'stable'] as const
export type VitalState = (typeof VITAL_STATES)[number]

export interface Vital {
  vital: VitalState
  /** CON rolls that kept them alive since they fell. 0 out of `dying`. */
  held_rounds: number
}

export const MAX_HELD_ROUNDS = 99

export type VitalEvent =
  /** No hit points left, with a major wound. Also who was stable and got worse. */
  | { type: 'fell' }
  /** The CON roll of each round, or of each hour once stable. A failure of who is dying is the end. */
  | { type: 'con_passed' }
  | { type: 'con_failed' }
  | { type: 'first_aid' }
  /** Only after the first aid. */
  | { type: 'medicine' }
  /** It was a mistake, or the Keeper decided so. */
  | { type: 'cleared' }
