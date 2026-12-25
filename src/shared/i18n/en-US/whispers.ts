import type { MessagesLike } from '../types.js'
import type { whispers as base } from '../pt-BR/whispers.js'

export const whispers = {
  title: 'Table headphones (LAN)'
} as const satisfies MessagesLike<typeof base>
