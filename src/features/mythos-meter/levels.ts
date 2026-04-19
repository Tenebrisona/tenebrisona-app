import { useMythosStore } from '../../state/mythos.store'
import { MYTHOS_LABELS } from '../../shared/game-labels'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import type { Hotkeys } from '../../shared/ui/use-hotkeys'
import type { MythosLevel } from '../../shared/types/audio.types'

export const LEVELS: { level: MythosLevel; numeral: string; name: string; sound: string; hotkey: string }[] = [
  { level: 1, ...MYTHOS_LABELS[1], sound: 'só o ambiente', hotkey: SESSION_SHORTCUTS.level1.keys[0] },
  { level: 2, ...MYTHOS_LABELS[2], sound: 'zumbido grave', hotkey: SESSION_SHORTCUTS.level2.keys[0] },
  { level: 3, ...MYTHOS_LABELS[3], sound: 'batimentos e golpes', hotkey: SESSION_SHORTCUTS.level3.keys[0] }
]
export const VACUUM_HOTKEY = SESSION_SHORTCUTS.vacuum.keys[0]

export function toggleVacuum(): void {
  const { isVacuum, dispatch } = useMythosStore.getState()
  dispatch({ type: isVacuum ? 'vacuum_ended' : 'vacuum_started' })
}

export const MYTHOS_HOTKEYS: Hotkeys = { [VACUUM_HOTKEY.toLowerCase()]: toggleVacuum }
for (const { level, hotkey } of LEVELS) {
  MYTHOS_HOTKEYS[hotkey.toLowerCase()] = () => useMythosStore.getState().dispatch({ type: 'level_set', level })
}
