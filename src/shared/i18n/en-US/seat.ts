import type { MessagesLike } from '../types.js'
import type { seat as base } from '../pt-BR/seat.js'

/** The page on the phone of a player. It never says what is heard, nor who else is at the table. */
export const seat = {
  title: 'Investigator’s headphones',
  connect: 'Connect Headphones to the Table',
  resume: 'Turn the sound back on',
  hint: 'Use headphones. Once connected, you can turn the screen off, but do not close this page. If the sound stops with the screen off, take the browser out of battery saving.',
  idle: 'Headphones off',
  connecting: 'Connecting',
  connected: 'Connected to the table',
  reconnecting: 'Reconnecting',
  blocked: 'The sound is paused on this phone',
  unsupported: 'This browser cannot play the sound of the table. Update it or use another one.',
  revoked: 'This link does not work. Ask the Keeper for a new one.',
  volume: 'Volume on this phone',
  needsScript: 'Turn on JavaScript to use the headphones.'
} as const satisfies MessagesLike<typeof base>
