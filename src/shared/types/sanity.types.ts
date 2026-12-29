/** Results of the real-time bout of madness table, in 1D10 order. */
export const BOUT_KINDS = [
  'amnesia',
  'psychosomatic_disability',
  'violence',
  'paranoia',
  'significant_person',
  'faint',
  'flee',
  'hysteria',
  'phobia',
  'mania'
] as const

export type BoutKind = (typeof BOUT_KINDS)[number]

export interface Bout {
  kind: BoutKind
  /** 1D10 combat rounds. */
  rounds: number
}

export type Insanity =
  /** `hours` is the 1D10 rolled when the insanity began. */
  | { type: 'temporary'; hours: number }
  | { type: 'indefinite' }

export type MindPhase =
  | { name: 'sane' }
  /** A single loss of 5 or more: waiting for the result of the INT roll. */
  | { name: 'int_check' }
  /** Insane, and the Keeper has not started the bout yet. */
  | { name: 'bout_due'; insanity: Insanity }
  | { name: 'bout'; insanity: Insanity; bout: Bout }
  /** Underlying insanity: any further loss brings another bout. */
  | { name: 'latent'; insanity: Insanity }
  /** Sanity reached 0. */
  | { name: 'permanent' }

/** The mental state of one investigator. Sanity is in points, not percent. */
export interface Mind {
  sanity: number
  /** Cthulhu Mythos skill; lowers the maximum Sanity. */
  mythos: number
  /** Sanity when the current game day began. */
  dayStart: number
  /** Points lost since then. Gains do not reduce it. */
  dayLoss: number
  phase: MindPhase
}

/** Dice results come in the event, so that transitions are deterministic. */
export type SanityEvent =
  /** `amount` is everything lost to one source. */
  | { type: 'sanity_lost'; amount: number }
  | { type: 'sanity_gained'; amount: number }
  /** Correction by the Keeper: never causes insanity by loss, and restarts the day count. */
  | { type: 'sanity_corrected'; sanity: number }
  | { type: 'mythos_changed'; mythos: number }
  | { type: 'int_check_passed'; hours: number }
  | { type: 'int_check_failed' }
  | { type: 'bout_started'; kind: BoutKind; rounds: number }
  /** A bout that came from outside, in who was sane: the insanity comes with it, and the Sanity stays as it is. */
  | { type: 'bout_forced'; kind: BoutKind; rounds: number; hours: number }
  | { type: 'bout_ended' }
  /** The Keeper decides when a game day ends. */
  | { type: 'day_ended' }
  | { type: 'temporary_insanity_ended' }
  | { type: 'indefinite_insanity_cured' }
  /** These three come from the sheet of the tabletop, which already decided them. None brings a bout, or changes the Sanity. */
  | { type: 'temporary_insanity_set'; hours: number }
  /** A bout that is going on, or due, goes on with it. */
  | { type: 'indefinite_insanity_set' }
  | { type: 'day_loss_set'; dayLoss: number }

/** Which value drives the soundtrack. */
export const GROUP_SANITY_MODES = ['average', 'worst'] as const
export type GroupSanityMode = (typeof GROUP_SANITY_MODES)[number]
