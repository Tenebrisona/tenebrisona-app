import type { MythosAffinity } from '../shared/asset-metadata'
import type { MythosLevel } from '../shared/types/audio.types'

export interface Tension {
  level: MythosLevel
  /** Drop to silence: everything is cut until it ends or the level changes. */
  isVacuum: boolean
  /** A pushed roll is being held. */
  isPushing: boolean
  /** How the last pushed roll ended; null if it was given up. */
  lastPush: PushResult | null
}

export type PushResult = 'success' | 'fail'

export type TensionEvent =
  | { type: 'level_set'; level: MythosLevel }
  | { type: 'vacuum_started' }
  | { type: 'vacuum_ended' }
  | { type: 'push_started' }
  /** `result` is null when the Keeper gives up. */
  | { type: 'push_ended'; result: PushResult | null }
  /** The session screen closed: what is held cannot go on without its button. */
  | { type: 'screen_left' }
  /** Another investigation was opened. */
  | { type: 'reset' }

export const CALM: Tension = { level: 1, isVacuum: false, isPushing: false, lastPush: null }

/** The tension changes the sound: above the level where a session starts. */
export const isTense = ({ level }: Pick<Tension, 'level'>): boolean => level !== CALM.level

/** The music that goes with a level of the Meter. 'refuge' is the relief, and belongs to none. */
export const affinityOf = (level: MythosLevel): MythosAffinity => `level${level}`

/** The sounds that go with the level first; the others keep their order. */
export function byAffinity<T extends { mythos_affinity: MythosAffinity | null }>(sounds: readonly T[], level: MythosLevel): T[] {
  const goes = (sound: T) => sound.mythos_affinity === affinityOf(level)
  return [...sounds.filter(goes), ...sounds.filter((sound) => !goes(sound))]
}

export function tensionReducer(state: Tension, event: TensionEvent): Tension {
  switch (event.type) {
    case 'level_set':
      // Choosing any level, even the current one, brings the sound back
      return event.level === state.level && !state.isVacuum ? state : { ...state, level: event.level, isVacuum: false }
    case 'vacuum_started':
      return state.isVacuum ? state : { ...state, isVacuum: true, isPushing: false }
    case 'vacuum_ended':
      return state.isVacuum ? { ...state, isVacuum: false } : state
    case 'push_started':
      return state.isPushing ? state : { ...state, isPushing: true, isVacuum: false, lastPush: null }
    case 'push_ended':
      return state.isPushing ? { ...state, isPushing: false, lastPush: event.result } : state
    case 'screen_left':
      return state.isVacuum || state.isPushing ? { ...state, isVacuum: false, isPushing: false } : state
    case 'reset':
      return CALM
  }
}
