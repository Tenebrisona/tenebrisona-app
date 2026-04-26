import type { ReactNode } from 'react'
import { PiXBold } from 'react-icons/pi'

type NoticeProps = {
  tone?: 'is-error' | 'is-success'
  onClose: () => void
  children: ReactNode
}

/** A message that stays until the Keeper closes it. */
export default function Notice({ tone, onClose, children }: NoticeProps) {
  return (
    <div className={`message library-notice ${tone ?? ''}`} role={tone === 'is-error' ? 'alert' : undefined}>
      <p>{children}</p>
      <button type="button" className="is-quiet is-icon" aria-label="Fechar aviso" onClick={onClose}>
        <PiXBold aria-hidden="true" />
      </button>
    </div>
  )
}
