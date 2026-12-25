import { useChaseStore } from '../../state/chase.store'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import type { Hotkeys } from '../../shared/ui/use-hotkeys'
import { startChase } from './chase-control'

const keyOf = (shortcut: { keys: readonly string[] }) => shortcut.keys[0].toLowerCase()
const send = (...args: Parameters<ReturnType<typeof useChaseStore.getState>['dispatch']>) => useChaseStore.getState().dispatch(...args)

/** No key ends the chase: a slip of the finger must not stop it. */
export const CHASE_HOTKEYS: Hotkeys = {
  [keyOf(SESSION_SHORTCUTS.chaseStart)]: () => startChase(),
  [keyOf(SESSION_SHORTCUTS.chaseCloser)]: () => send({ type: 'distance_changed', delta: -1 }),
  [keyOf(SESSION_SHORTCUTS.chaseFarther)]: () => send({ type: 'distance_changed', delta: 1 }),
  [keyOf(SESSION_SHORTCUTS.chaseFailed)]: () => send({ type: 'obstacle_failed' }),
  [keyOf(SESSION_SHORTCUTS.chaseCleared)]: () => send({ type: 'obstacle_cleared' })
}
