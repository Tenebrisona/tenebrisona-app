import type { MessagesLike } from '../types.js'
import type { vtt as base } from '../pt-BR/vtt.js'

export const vtt = {
  exportTitle: 'Folder for the Foundry VTT module',
  exportNameTaken: 'There is already a tenebrisona-vtt folder there, and it is not this module. Choose another folder.',
  exportFailed: 'Could not write the module. Choose a folder where you can write.'
} as const satisfies MessagesLike<typeof base>
