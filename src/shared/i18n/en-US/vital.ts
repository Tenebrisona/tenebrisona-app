import type { MessagesLike } from '../types.js'
import type { vital as base } from '../pt-BR/vital.js'

export const vital = {
  dying: 'Dying',
  dyingHeld_one: 'Dying, {count} round',
  dyingHeld_other: 'Dying, {count} rounds',
  dyingBrief: 'Dying ({held})',
  stable: 'Stabilized',
  fallNamed: '{name} is at death’s door',
  clearNamed: 'Take {name} away from death’s door',
  group: 'Life of {name}',
  isDying: 'is dying',
  isStable: 'was stabilized',
  conPassed: 'CON passed',
  conFailed: 'CON failed',
  confirmDeath: 'Confirm death',
  firstAid: 'First Aid worked',
  medicine: 'Medicine worked',
  dyingHint: 'A CON roll at the end of each round. Only First Aid stabilizes.',
  stableHint: 'A CON roll each hour, until Medicine.'
} as const satisfies MessagesLike<typeof base>
