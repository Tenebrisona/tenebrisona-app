import type { MouseEvent } from 'react'
import { flushSync } from 'react-dom'

type MoveButtonsProps = {
  /** What moves, for screen readers: "passo 2", for example. */
  name: string
  index: number
  count: number
  onMove: (step: -1 | 1) => void
}

/** Moves an item up or down in its list, and keeps the focus on it, so the key can be pressed again. */
export default function MoveButtons({ name, index, count, onMove }: MoveButtonsProps) {
  const move = (event: MouseEvent<HTMLButtonElement>, step: -1 | 1) => {
    const button = event.currentTarget
    if (button.getAttribute('aria-disabled') === 'true') return
    // The browser drops the focus of an element that changes place in the page
    flushSync(() => onMove(step))
    button.focus()
  }

  return (
    <>
      <button type="button" aria-label={`Subir ${name}`} aria-disabled={index === 0} onClick={(e) => move(e, -1)}>
        <span aria-hidden="true">↑</span>
      </button>
      <button type="button" aria-label={`Descer ${name}`} aria-disabled={index === count - 1} onClick={(e) => move(e, 1)}>
        <span aria-hidden="true">↓</span>
      </button>
    </>
  )
}
