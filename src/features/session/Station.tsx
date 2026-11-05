import type { ReactNode } from 'react'

type StationProps = {
  id: 'table' | 'stage' | 'tension'
  title: string
  children: ReactNode
}

/** Station — one of the three areas of Ao Vivo. */
export default function Station({ id, title, children }: StationProps) {
  return (
    <section className={`station is-${id}`} aria-labelledby={`station-${id}`}>
      <h3 id={`station-${id}`} className="station-title">{title}</h3>
      {children}
    </section>
  )
}
