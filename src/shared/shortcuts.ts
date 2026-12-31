import type { MessageKey } from './i18n/index.js'
import type { ShortcutMode } from './types/settings.types.js'

export interface Shortcut {
  /** As they are printed on the buttons. */
  keys: readonly string[]
  /** Already in the language of the screen. */
  action: string
}

export interface SessionShortcut {
  keys: readonly string[]
  actionKey: MessageKey
}

/** Every single-key shortcut of the session. The screens bind these keys, and any list of shortcuts reads them from here. */
export const SESSION_SHORTCUTS = {
  level1: { keys: ['Q'], actionKey: 'shortcuts.level1' },
  level2: { keys: ['W'], actionKey: 'shortcuts.level2' },
  level3: { keys: ['E'], actionKey: 'shortcuts.level3' },
  vacuum: { keys: ['V'], actionKey: 'shortcuts.vacuum' },
  push: { keys: ['R'], actionKey: 'shortcuts.push' },
  pushSuccess: { keys: ['S'], actionKey: 'shortcuts.pushSuccess' },
  pushFail: { keys: ['F'], actionKey: 'shortcuts.pushFail' },
  /** Far from the V of the Vácuo: a slip between them would silence the table. */
  dialogue: { keys: ['L'], actionKey: 'shortcuts.dialogue' },
  /** Of "journal". Its neighbours do nothing, so a slip makes no sound. */
  dossier: { keys: ['J'], actionKey: 'shortcuts.dossier' },
  /** No key ends a chase: that takes a click. */
  chaseStart: { keys: ['P'], actionKey: 'shortcuts.chaseStart' },
  chaseCloser: { keys: ['A'], actionKey: 'shortcuts.chaseCloser' },
  chaseFarther: { keys: ['D'], actionKey: 'shortcuts.chaseFarther' },
  chaseFailed: { keys: ['T'], actionKey: 'shortcuts.chaseFailed' },
  chaseCleared: { keys: ['G'], actionKey: 'shortcuts.chaseCleared' },
  effects: { keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9'], actionKey: 'shortcuts.effects' },
  /** F10 and up belong to the window and to the system. */
  scenes: { keys: ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9'], actionKey: 'shortcuts.scenes' },
  cancelScene: { keys: ['Esc'], actionKey: 'shortcuts.cancelScene' },
  /** Of the sequence that waits for it. G is taken by the chase, and the space bar would press the focused button. */
  go: { keys: ['O'], actionKey: 'shortcuts.go' },
  undoLoss: { keys: ['Ctrl+Z'], actionKey: 'shortcuts.undoLoss' },
  nextTrack: { keys: ['N'], actionKey: 'shortcuts.nextTrack' }
} as const satisfies Record<string, SessionShortcut>

/** In the Voice Creator, while there is a recording to compare. In a field of text it is a letter. */
export const COMPARE_KEY = 'C'

/** WCAG 2.1.4 is about keys that type something. F1 to F9 and Esc stay as they are in every mode, and Alt+F4 closes the window. */
const isCharacterKey = (key: string): boolean => key.length === 1

/** What the hints, `aria-keyshortcuts` and the list of shortcuts say of a key. Undefined when it is off. */
export function keyLabel(key: string, mode: ShortcutMode): string | undefined {
  if (!isCharacterKey(key) || mode === 'on') return key
  return mode === 'alt' ? `Alt+${key}` : undefined
}

type Pressed = Pick<KeyboardEvent, 'key' | 'altKey' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'getModifierState'>

/**
 * Whether this press, with its modifiers, is a shortcut in this mode. AltGr comes
 * as Ctrl+Alt on Windows and types a character, so it is never Alt.
 * `altOptional` is for the keys that answer while another one is held: Alt may be up by then.
 */
export function isShortcutPress(event: Pressed, mode: ShortcutMode, altOptional = false): boolean {
  if (event.ctrlKey || event.metaKey || event.getModifierState('AltGraph')) return false
  if (!isCharacterKey(event.key)) return !event.altKey
  if (mode === 'off') return false
  if (mode === 'on') return !event.altKey
  return event.altKey || altOptional
}

/** Ctrl and a key, and nothing else: with Shift it usually means redo. It is the same in every mode. */
export function isCtrlPress(event: Pressed): boolean {
  return event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey && !event.getModifierState('AltGraph')
}
