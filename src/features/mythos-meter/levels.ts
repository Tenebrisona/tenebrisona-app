import { useMythosStore } from '../../state/mythos.store'
import type { Hotkeys } from '../../shared/ui/use-hotkeys'
import type { MythosLevel } from '../../shared/types/audio.types'

export const LEVELS: { level: MythosLevel; numeral: string; name: string; sound: string; hotkey: string }[] = [
  { level: 1, numeral: 'I', name: 'Investigação', sound: 'só o ambiente', hotkey: 'Q' },
  { level: 2, numeral: 'II', name: 'Presságio', sound: 'zumbido grave', hotkey: 'W' },
  { level: 3, numeral: 'III', name: 'Encontro', sound: 'batimentos e golpes', hotkey: 'E' }
]
export const VACUUM_HOTKEY = 'V'

export function toggleVacuum(): void {
  const { isVacuum, dispatch } = useMythosStore.getState()
  dispatch({ type: isVacuum ? 'vacuum_ended' : 'vacuum_started' })
}

export const MYTHOS_HOTKEYS: Hotkeys = { [VACUUM_HOTKEY.toLowerCase()]: toggleVacuum }
for (const { level, hotkey } of LEVELS) {
  MYTHOS_HOTKEYS[hotkey.toLowerCase()] = () => useMythosStore.getState().dispatch({ type: 'level_set', level })
}
