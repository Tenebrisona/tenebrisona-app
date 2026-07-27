import type { MessagesLike } from '../types.js'
import type { psychological as base } from '../pt-BR/psychological.js'

export const psychological = {
  title: 'Psychological Effects'
} as const satisfies MessagesLike<typeof base>
