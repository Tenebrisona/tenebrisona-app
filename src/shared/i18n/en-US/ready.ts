import type { MessagesLike } from '../types.js'
import type { ready as base } from '../pt-BR/ready.js'

export const ready = {
  title: 'Ready for Live',
  present: '{count} of {total} at the table',
  effects_one: '{count} effect',
  effects_other: '{count} effects',
  loops_one: '{count} loop',
  loops_other: '{count} loops',
  voices_one: '{count} voice of yours',
  voices_other: '{count} voices of yours',
  allVoices: 'All voices',
  noVoice: 'No voice',
  missing_one: '{count} missing file ({names}): locate in Liber Azathoth',
  missing_other: '{count} missing files ({names}): locate in Liber Azathoth',
  missingHint: '{missing}: {names}. Locate in Liber Azathoth'
} satisfies MessagesLike<typeof base>
