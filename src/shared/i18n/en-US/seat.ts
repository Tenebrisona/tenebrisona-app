import type { MessagesLike } from '../types.js'
import type { seat as base } from '../pt-BR/seat.js'

/** The page on the phone of a player. */
export const seat = {
  title: 'Investigator’s headphones'
} as const satisfies MessagesLike<typeof base>
