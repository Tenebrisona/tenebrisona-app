import type { MessagesLike } from '../types.js'
import type { live as base } from '../pt-BR/live.js'

export const live = {
  table: 'Table and Sanity',
  stage: 'Sound stage',
  tension: 'Tension and voice',
  tensionOnly: 'Tension',
  now: 'On stage now',
  nothingOn: 'Nothing on stage',
  sequence: '{name}, step {step} of {total}',
  atmosphere_one: '{name}, {count} layer',
  atmosphere_other: '{name}, {count} layers',
  track: '{name}: {title}',
  strike: 'Strike a sting of the scene now',
  strikeVacuum: 'In the Void, the stings wait',
  stopScene: 'End the continuous scene',
  active_one: 'Active, {count} layer',
  active_other: 'Active, {count} layers',
  stopRunning: 'End {name}, {detail}',
  noEffects: 'No effect in Live. Choose them on the Sounds tab of Prep.',
  allAway: 'Nobody is in the session today. Mark who came in Prep.'
} satisfies MessagesLike<typeof base>
