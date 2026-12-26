import { toggleDialogueMode } from '../../state/volume.store'
import { SESSION_SHORTCUTS } from '../../shared/shortcuts'
import type { Hotkeys } from '../../shared/ui/use-hotkeys'

export const DIALOGUE_HOTKEY = SESSION_SHORTCUTS.dialogue.keys[0]

export const SUBMIX_HOTKEYS: Hotkeys = { [DIALOGUE_HOTKEY.toLowerCase()]: toggleDialogueMode }
