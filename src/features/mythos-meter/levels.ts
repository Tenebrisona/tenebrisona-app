import { useMythosStore } from '../../state/mythos.store'
import { MYTHOS_NUMERALS } from '../../shared/game-labels'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import type { Hotkeys } from '../../shared/ui/use-hotkeys'
import type { MythosLevel } from '../../shared/types/audio.types'

export const LEVELS: { level: MythosLevel; numeral: string; hotkey: string }[] = [
  { level: 1, numeral: MYTHOS_NUMERALS[1], hotkey: SESSION_SHORTCUTS.level1.keys[0] },
  { level: 2, numeral: MYTHOS_NUMERALS[2], hotkey: SESSION_SHORTCUTS.level2.keys[0] },
  { level: 3, numeral: MYTHOS_NUMERALS[3], hotkey: SESSION_SHORTCUTS.level3.keys[0] }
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
