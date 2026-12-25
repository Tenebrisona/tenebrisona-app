import type { MessagesLike } from '../types.js'
import type { vtt as base } from '../pt-BR/vtt.js'

export const vtt = {
  exportTitle: 'Folder for the Foundry VTT module',
  exportNameTaken: 'There is already a tenebrisona-vtt folder there, and it is not this module. Choose another folder.',
  exportFailed: 'Could not write the module. Choose a folder where you can write.',
  title: 'VTT integration',
  enable: 'Turn on the local bridge (127.0.0.1)',
  enableHint: 'The VTT on this computer sends Sanity and tension to the app.',
  port: 'Port',
  portInvalid: 'Use a number from {min} to {max}.',
  combat: 'Combat in the VTT changes the Mythos Meter',
  combatHint: 'Starting a combat raises the tension of the table.',
  stateOff: 'Off',
  stateWaiting: 'Waiting for the VTT',
  stateConnected: 'Connected — {names}',
  statePortInUse: 'Port in use. Choose another one.',
  stateFailed: 'The bridge did not open. Turn it off and on again.',
  copyToken: 'Copy token',
  copied: 'Token copied. Paste it into the VTT module.',
  copyFailed: 'Could not copy the token. Try again.',
  newToken: 'Make a new token',
  newTokenTitle: 'Make a new token?',
  newTokenText: 'Whoever uses the old token is disconnected. The new one goes to the clipboard: paste it into the VTT.',
  newTokenConfirm: 'Make and copy',
  rotated: 'New token copied. Paste it into the VTT module.',
  rotateFailed: 'Could not make the token. The old one still works.',
  notSaved: 'Could not save the choice. Try again.',
  export: 'Export Foundry VTT module',
  exported: 'Module saved in {folder}'
} as const satisfies MessagesLike<typeof base>
