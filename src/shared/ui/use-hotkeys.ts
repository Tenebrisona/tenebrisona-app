import { useCallback, useEffect, useRef } from 'react'

export type Hotkeys = Record<string, () => void>

/**
 * Single-key shortcuts, by lowercase `event.key`. They rest while a modal is
 * open or text is being typed, and ignore a key that is held down.
 *
 * A field with `data-hotkeys` lets them through, because in Ao Vivo the focus
 * must not silence the keys: a select only keeps the keys that move in it, and
 * an input only keeps the digits.
 */
export function useHotkeys(hotkeys: Hotkeys): void {
  const current = useRef(hotkeys)
  useEffect(() => {
    current.current = hotkeys
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented) return
      if (isTyping(event) || document.querySelector('dialog[open]')) return
      const action = current.current[event.key.toLowerCase()]
      if (!action) return
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

/** A shortcut that matters for as long as it is held. The result says if it still is. */
export function useHeldKey(key: string, onPress: () => void): () => boolean {
  const isHeld = useRef(false)
  useHotkeys({
    [key]: () => {
      isHeld.current = true
      onPress()
    }
  })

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

function isTyping({ target, key }: KeyboardEvent): boolean {
  if (target instanceof HTMLSelectElement) return !('hotkeys' in target.dataset)
  if (target instanceof HTMLInputElement) {
    if ('hotkeys' in target.dataset) return /^\d$/.test(key)
    return target.type !== 'range' && target.type !== 'radio' && target.type !== 'checkbox'
  }
  return target instanceof HTMLTextAreaElement
}
