import type { MessagesLike } from '../types.js'
import type { mythos as base } from '../pt-BR/mythos.js'

export const mythos = {
  meter: 'Mythos Meter',
  levels: 'Tension level',
  levelLabel: 'Level {numeral}: {name}, {sound}',
  sound1: 'ambience only',
  sound2: 'low drone',
  sound3: 'heartbeat and ambience',
  vacuumOn: 'Vacuum on',
  vacuum: 'Vacuum',
  vacuumBack: 'press to bring back',
  vacuumCut: 'cuts everything at once',
  noCompatible: 'No other music in the library goes with ',
  compatible: 'Goes with ',
  andMore: ' and {count} more',
  pushRoll: 'Push the Roll',
  orKey: 'Or {key}, with {hold} held',
  success: 'Success',
  fail: 'Failure',
  release: 'release',
  up: 'up',
  or: 'or',
  down: 'down',
  holdOr: 'hold, or',
  hold: 'hold',
  giveUp: 'Give up the roll'
} as const satisfies MessagesLike<typeof base>
