import { useState } from 'react'
import type { FocusEvent, KeyboardEvent, ReactNode } from 'react'
import './truncation-tip.css'

type Tip = { text: string; left: number; top: number }

/** Descenders alone make a box scroll a little, with nothing cut. */
const HALF_LINE_PX = 6

type TruncationTipProps = {
  /** The text, inside a control, that its box may cut. */
  selector: string
  children: ReactNode
}

/**
 * TruncationTip — shows the whole text of a cut name while the keyboard is on its
 * control. The pointer has the `title`, and a screen reader the label.
 */
export default function TruncationTip({ selector, children }: TruncationTipProps) {
  const [tip, setTip] = useState<Tip | null>(null)

  const show = (e: FocusEvent<HTMLDivElement>) => {
    const name = e.target.matches(':focus-visible') ? e.target.querySelector(selector) : null
    if (!name || (name.scrollHeight - name.clientHeight < HALF_LINE_PX && name.scrollWidth <= name.clientWidth)) return setTip(null)
    const { left, bottom } = e.target.getBoundingClientRect()
    setTip({ text: name.textContent ?? '', left, top: bottom })
  }

  const dismiss = (e: KeyboardEvent) => {
    if (e.key === 'Escape') setTip(null)
  }

  return (
    <div className="truncation-tip-area" onFocus={show} onBlur={() => setTip(null)} onKeyDown={dismiss}>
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
