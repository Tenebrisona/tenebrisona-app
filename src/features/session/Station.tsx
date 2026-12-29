import type { ReactNode } from 'react'

type StationProps = {
  id: 'table' | 'stage' | 'tension'
  title: string
  /** Takes the place of the title, which then only names the area. */
  heading?: ReactNode
  /** Under something else: its controls wait, and only the keys of the session still act on it. */
  isCovered?: boolean
  children: ReactNode
}

/** Station — one of the three areas of Ao Vivo. */
export default function Station({ id, title, heading, isCovered = false, children }: StationProps) {
  return (
    <section className={`station is-${id}`} inert={isCovered} aria-label={heading ? title : undefined} aria-labelledby={heading ? undefined : `station-${id}`}>
      {heading ?? <h3 id={`station-${id}`} className="station-title">{title}</h3>}
      {children}
    </section>
  )
}
