import type { MessagesLike } from '../types.js'
import type { common as base } from '../pt-BR/common.js'

export const common = {
  cancel: 'Cancel',
  close: 'Close',
  retry: 'Try again',
  stopAll: 'Stop everything',
  mainMenu: 'Main menu',
  copyOf: '{name} (copy)'
} as const satisfies MessagesLike<typeof base>
