import { SESSION_SHORTCUTS } from './shortcuts.js'
import type { GlobalShortcutMode } from './types/settings.types.js'

const { level1, level2, level3, vacuum, dialogue, push, pushSuccess, pushFail, effects } = SESSION_SHORTCUTS

/** What answers while another program has the focus, each with the letter or number that it has in the app. */
export const GLOBAL_SHORTCUTS = {
  level1: level1.keys[0],
  level2: level2.keys[0],
  level3: level3.keys[0],
  vacuum: vacuum.keys[0],
  dialogue: dialogue.keys[0],
  push: push.keys[0],
  pushSuccess: pushSuccess.keys[0],
  pushFail: pushFail.keys[0],
  effect1: effects.keys[0],
  effect2: effects.keys[1],
  effect3: effects.keys[2],
  effect4: effects.keys[3],
  effect5: effects.keys[4],
  effect6: effects.keys[5],
  effect7: effects.keys[6],
  effect8: effects.keys[7],
  effect9: effects.keys[8]
} as const
export type GlobalShortcutId = keyof typeof GLOBAL_SHORTCUTS
export const GLOBAL_SHORTCUT_IDS = Object.keys(GLOBAL_SHORTCUTS) as GlobalShortcutId[]
export const EFFECT_SHORTCUT_IDS = GLOBAL_SHORTCUT_IDS.filter((id) => id.startsWith('effect'))

/** Never Ctrl+Alt alone: that is AltGr, which types / and ? on a Brazilian keyboard. */
const MODIFIERS = {
  'alt-shift': 'Alt+Shift',
  'ctrl-alt-shift': 'Ctrl+Alt+Shift'
} as const satisfies Record<Exclude<GlobalShortcutMode, 'off'>, string>

/** Both what the screen shows and what Electron registers. */
export const globalLabel = (id: GlobalShortcutId, mode: Exclude<GlobalShortcutMode, 'off'>): string => `${MODIFIERS[mode]}+${GLOBAL_SHORTCUTS[id]}`
