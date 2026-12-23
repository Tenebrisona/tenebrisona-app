import { useCallback, useEffect, useRef } from 'react'
import { isCtrlPress, isShortcutPress } from '../shortcuts'
import type { ShortcutMode } from '../types/settings.types'

export type Hotkeys = Record<string, () => void>

/**
 * Single-key shortcuts, by lowercase `event.key`, as `mode` asks for them. They
 * rest while a modal is open or text is being typed, and ignore a key that is
 * held down. `ctrl+` before the key asks for Ctrl, in every mode.
 *
 * A field with `data-hotkeys` lets them through, because in Ao Vivo the focus
 * must not silence the keys: a select only keeps the keys that move in it, and
 * an input only keeps the digits. Ctrl always belongs to the text of a field.
 */
export function useHotkeys(hotkeys: Hotkeys, mode: ShortcutMode, { altOptional = false } = {}): void {
  const current = useRef({ hotkeys, mode, altOptional })
  useEffect(() => {
    current.current = { hotkeys, mode, altOptional }
  })

  useEffect(() => {
    // Alt alone would open the menu of the window, which takes the next keys and hides the keyup of a held one
    const keepMenuClosed = (event: KeyboardEvent) => {
      if (event.key === 'Alt' && current.current.mode === 'alt') event.preventDefault()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      keepMenuClosed(event)
      const { hotkeys, mode, altOptional } = current.current
      const isCtrl = isCtrlPress(event)
      if (event.repeat || event.defaultPrevented || (!isCtrl && !isShortcutPress(event, mode, altOptional))) return
      if (isTyping(event) || document.querySelector('dialog[open]')) return
      const key = event.key.toLowerCase()
      const action = hotkeys[isCtrl ? `ctrl+${key}` : key]
      if (!action) return
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', keepMenuClosed)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', keepMenuClosed)
    }
  }, [])
}

/** A shortcut that matters for as long as it is held, with or without Alt after the press. The result says if it still is. */
export function useHeldKey(key: string, mode: ShortcutMode, onPress: () => void): () => boolean {
  const isHeld = useRef(false)
  useHotkeys({
    [key]: () => {
      isHeld.current = true
      onPress()
    }
  }, mode)

  useEffect(() => {
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === key) isHeld.current = false
    }
    // Another window gets the keyup
    const onBlur = () => {
      isHeld.current = false
    }
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [key])

  return useCallback(() => isHeld.current, [])
}

function isTyping({ target, key, ctrlKey }: KeyboardEvent): boolean {
  if (target instanceof HTMLSelectElement) return !('hotkeys' in target.dataset)
  if (target instanceof HTMLInputElement) {
    if ('hotkeys' in target.dataset) return ctrlKey || /^\d$/.test(key)
    return target.type !== 'range' && target.type !== 'radio' && target.type !== 'checkbox'
  }
  return target instanceof HTMLTextAreaElement
}
