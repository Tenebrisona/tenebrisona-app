import type { KeyboardEvent } from 'react'
import { PiWarningFill } from 'react-icons/pi'

type IndexTab<Id extends string> = {
  id: Id
  label: string
  /** What the warning in the tab says to a screen reader. Without it, there is no warning. */
  warning?: string | null
}

type IndexTabsProps<Id extends string> = {
  tabs: readonly IndexTab<Id>[]
  open: Id
  onOpen: (id: Id) => void
  /** Of the list, for a screen reader. */
  label: string
  /** Each tab is `<name>-tab-<id>`, and the page that they change must be `<name>-tabpanel`. */
  name: string
  className: string
}

/** The tabs of an index: one Tab stop, and the arrows go around them. */
export default function IndexTabs<Id extends string>({ tabs, open, onOpen, label, name, className }: IndexTabsProps<Id>) {
  const move = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const next = tabs[(tabs.findIndex(({ id }) => id === open) + step + tabs.length) % tabs.length].id
    onOpen(next)
    document.getElementById(`${name}-tab-${next}`)?.focus()
  }

  return (
    <div className={className} role="tablist" aria-label={label} onKeyDown={move}>
      {tabs.map(({ id, label, warning }) => (
        <button
          key={id}
          id={`${name}-tab-${id}`}
          type="button"
          role="tab"
          className="index-tab"
          data-ui-sound="small"
          aria-selected={open === id}
          aria-controls={`${name}-tabpanel`}
          tabIndex={open === id ? 0 : -1}
          onClick={() => onOpen(id)}
        >
          {warning && <PiWarningFill className="tab-warning" role="img" aria-label={warning} />}
          {label}
        </button>
      ))}
    </div>
  )
}
