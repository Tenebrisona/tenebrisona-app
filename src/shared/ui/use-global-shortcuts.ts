import { useEffect, useRef } from 'react'
import type { GlobalShortcutId } from '../global-shortcuts'

export type GlobalActions = Partial<Record<GlobalShortcutId, () => void>>

/**
 * What the keys of the system do while this is on the screen. Unlike the keys of
 * the app, they never rest: the Keeper is in another program, and no text is typed with them.
 */
export function useGlobalShortcuts(actions: GlobalActions): void {
  const current = useRef(actions)
  useEffect(() => {
    current.current = actions
  })
  useEffect(() => window.api.onGlobalShortcut((id) => current.current[id]?.()), [])
}
