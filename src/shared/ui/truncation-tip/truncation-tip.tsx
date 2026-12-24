import { useState } from 'react'
import type { FocusEvent, KeyboardEvent, MouseEvent, ReactNode } from 'react'
import './truncation-tip.css'

type Tip = { text: string; left: number; top?: number; bottom?: number }

/** Descenders alone make a box scroll a little, with nothing cut. */
const HALF_LINE_PX = 6

/** Room for a tip of three lines. With less than this below the control, it goes above. */
const TIP_ROOM_PX = 84

const isCut = (node: Element) =>
  node.scrollHeight - node.clientHeight >= HALF_LINE_PX || node.scrollWidth > node.clientWidth

type TruncationTipProps = {
  /** The texts, inside a control, that their boxes may cut. */
  selector: string
  children: ReactNode
}

/**
 * TruncationTip — shows the whole text of a cut name while the keyboard is on its
 * control. The pointer has the `title`, and a screen reader the label.
 */
export default function TruncationTip({ selector, children }: TruncationTipProps) {
  const [tip, setTip] = useState<Tip | null>(null)

  const show = (control: Element) => {
    const names = control.matches(':focus-visible') ? [...control.querySelectorAll(selector)] : []
    if (!names.some(isCut)) return setTip(null)
    const { left, top, bottom } = control.getBoundingClientRect()
    const text = names.map((name) => name.textContent).join('\n')
    setTip({ text, left, ...(window.innerHeight - bottom < TIP_ROOM_PX ? { bottom: window.innerHeight - top } : { top: bottom }) })
  }

  // Pressed with the keyboard, a control may get another text to cut
  const update = (e: MouseEvent<HTMLDivElement>) => {
    const control = (e.target as Element).closest('button')
    if (control) requestAnimationFrame(() => show(control))
  }

  const dismiss = (e: KeyboardEvent) => {
    if (e.key === 'Escape') setTip(null)
  }

  return (
    <div className="truncation-tip-area" onFocus={(e: FocusEvent) => show(e.target)} onClick={update} onBlur={() => setTip(null)} onKeyDown={dismiss}>
      {children}
      {tip && (
        // In the top layer, where no list that scrolls can cut it
        <div ref={(node) => node?.showPopover()} popover="manual" className={`truncation-tip ${tip.bottom === undefined ? '' : 'is-above'}`} style={{ left: tip.left, top: tip.top, bottom: tip.bottom }} aria-hidden="true">
          {tip.text}
        </div>
      )}
    </div>
  )
}
