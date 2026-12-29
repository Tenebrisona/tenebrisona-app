import { GLOBAL_SHORTCUT_IDS, globalLabel } from '../../src/shared/global-shortcuts.js'
import type { GlobalShortcutId } from '../../src/shared/global-shortcuts.js'
import type { GlobalShortcutMode } from '../../src/shared/types/settings.types.js'

/** A held key repeats, and Electron does not tell a repeat from a press. No one presses the same key this fast. */
const REPEAT_GAP_MS = 120
/** The first repeat comes later, after up to 1 s on Windows, and would undo a toggle. An effect may be fired many times in a row, so it does not wait. */
const TOGGLE_REST_MS = 1100

interface Registry {
  register: (accelerator: string, callback: () => void) => boolean
  unregister: (accelerator: string) => void
}

/** The keys of the system that the app holds. It holds them only while it has something to do with them. */
export function createGlobalShortcuts(registry: Registry, onPress: (id: GlobalShortcutId) => void, now: () => number = () => performance.now()) {
  let held: string[] = []

  const release = () => {
    for (const accelerator of held) registry.unregister(accelerator)
    held = []
  }

  /** In the place of the ones held before. Returns the ones that another program already has. */
  const claim = (mode: GlobalShortcutMode): GlobalShortcutId[] => {
    release()
    if (mode === 'off') return []
    return GLOBAL_SHORTCUT_IDS.filter((id) => {
      const accelerator = globalLabel(id, mode)
      const rest = id.startsWith('effect') ? 0 : TOGGLE_REST_MS
      let last = -Infinity
      let lastTaken = -Infinity
      const isMine = registry.register(accelerator, () => {
        const at = now()
        const isRepeat = at - last < REPEAT_GAP_MS || at - lastTaken < rest
        last = at
        if (isRepeat) return
        lastTaken = at
        onPress(id)
      })
      if (isMine) held.push(accelerator)
      return !isMine
    })
  }

  return { claim, release }
}
