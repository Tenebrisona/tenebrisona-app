import { useEffect, useState } from 'react'
import { useGlobalShortcutsStore } from '../../state/global-shortcuts.store'
import { useMythosStore } from '../../state/mythos.store'
import { toggleDialogueMode } from '../../state/volume.store'
import { globalLabel } from '../../shared/global-shortcuts'
import type { GlobalShortcutId } from '../../shared/global-shortcuts'
import type { GlobalActions } from '../../shared/ui/use-global-shortcuts'
import { toggleVacuum } from '../mythos-meter/levels'

const send = (...args: Parameters<ReturnType<typeof useMythosStore.getState>['dispatch']>) => useMythosStore.getState().dispatch(...args)

/** The effects are in the soundboard, which knows the ones in sight. The system does not tell when a key is let go, so R starts the roll and, pressed again, gives it up. */
export const SESSION_GLOBAL_ACTIONS: GlobalActions = {
  level1: () => send({ type: 'level_set', level: 1 }),
  level2: () => send({ type: 'level_set', level: 2 }),
  level3: () => send({ type: 'level_set', level: 3 }),
  vacuum: toggleVacuum,
  dialogue: toggleDialogueMode,
  push: () => send(useMythosStore.getState().isPushing ? { type: 'push_ended', result: null } : { type: 'push_started' }),
  pushSuccess: () => send({ type: 'push_ended', result: 'success' }),
  pushFail: () => send({ type: 'push_ended', result: 'fail' })
}

/** Holds the keys of the system for as long as the investigation is on the screen. Returns the ones that another program has, as they are printed. */
export function useClaimedShortcuts(): string[] {
  const mode = useGlobalShortcutsStore((s) => s.mode)
  const [refused, setRefused] = useState<GlobalShortcutId[]>([])
  useEffect(() => void useGlobalShortcutsStore.getState().load(), [])
  useEffect(() => {
    if (mode === 'off') return
    let isCurrent = true
    window.api.claimGlobalShortcuts(mode).then(
      (ids) => {
        if (isCurrent) setRefused(ids)
      },
      (error: unknown) => console.error('[Session]', error)
    )
    return () => {
      isCurrent = false
      window.api.claimGlobalShortcuts('off').catch((error: unknown) => console.error('[Session]', error))
    }
  }, [mode])
  return mode === 'off' ? [] : refused.map((id) => globalLabel(id, mode))
}
