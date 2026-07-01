import { useState } from 'react'
import type { FocusEvent, KeyboardEvent, MouseEvent, ReactNode } from 'react'
import './truncation-tip.css'

type Tip = { text: string; left: number; top: number }

/** Descenders alone make a box scroll a little, with nothing cut. */
const HALF_LINE_PX = 6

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
    const { left, bottom } = control.getBoundingClientRect()
    setTip({ text: names.map((name) => name.textContent).join('\n'), left, top: bottom })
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
        <div ref={(node) => node?.showPopover()} popover="manual" className="truncation-tip" style={{ left: tip.left, top: tip.top }} aria-hidden="true">
          {tip.text}
        </div>
      )}
    </div>
  )
}
