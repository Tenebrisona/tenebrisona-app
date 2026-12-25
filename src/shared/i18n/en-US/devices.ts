import type { MessagesLike } from '../types.js'
import type { devices as base } from '../pt-BR/devices.js'

export const devices = {
  title: 'Audio devices'
} as const satisfies MessagesLike<typeof base>
