import type { ShortcutMode } from './types/settings.types'

export interface Shortcut {
  /** As they are printed on the buttons. */
  keys: readonly string[]
  action: string
}

/** Every single-key shortcut of the session. The screens bind these keys, and any list of shortcuts reads them from here. */
export const SESSION_SHORTCUTS = {
  level1: { keys: ['Q'], action: 'Mythos Meter I, Investigação' },
  level2: { keys: ['W'], action: 'Mythos Meter II, Presságio' },
  level3: { keys: ['E'], action: 'Mythos Meter III, Encontro' },
  vacuum: { keys: ['V'], action: 'Ligar ou desligar o Vácuo' },
  push: { keys: ['R'], action: 'Forçar a Rolagem: segure enquanto os dados rolam' },
  pushSuccess: { keys: ['S'], action: 'Sucesso na rolagem, enquanto R está segurado' },
  pushFail: { keys: ['F'], action: 'Falha na rolagem, enquanto R está segurado' },
  effects: { keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9'], action: 'Tocar um dos nove primeiros efeitos à vista' },
  /** F9 and up belong to the window and to the system. */
  scenes: { keys: ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'], action: 'Iniciar ou cancelar uma das oito primeiras cenas, no Ao Vivo' },
  cancelScene: { keys: ['Esc'], action: 'Cancelar a cena em curso, no Ao Vivo' },
  undoLoss: { keys: ['Ctrl+Z'], action: 'Desfazer a última perda de Sanidade, no Ao Vivo e na aba Investigadores' },
  nextTrack: { keys: ['N'], action: 'Próxima faixa da playlist, no Ao Vivo' }
} as const satisfies Record<string, Shortcut>

/** WCAG 2.1.4 is about keys that type something. F1 to F8 and Esc stay as they are in every mode, and Alt+F4 closes the window. */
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
