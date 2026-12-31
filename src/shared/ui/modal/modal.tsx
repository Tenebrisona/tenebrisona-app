import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { t } from '../../i18n'
import './modal.css'

type ModalProps = {
  title: string
  /** For a modal that needs another width. */
  className?: string
  /** For a modal to be read, which may be long: the button to close stays beside the title. */
  isReading?: boolean
  onClose: () => void
  children: ReactNode
}

/**
 * Native modal dialog: the browser keeps the focus inside it, focuses the first
 * control when it opens and gives the focus back when it closes. Mount it to
 * open and unmount it to close.
 */
export default function Modal({ title, className, isReading = false, onClose, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  // A layout effect closes the dialog while it is still in the page, which returns the focus.
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog
      ref={ref}
      className={className ? `modal ${className}` : 'modal'}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      {isReading ? (
        <header className="modal-head">
          <h3 id={titleId}>{title}</h3>
          <button type="button" data-ui-sound="small" onClick={onClose}>{t('common.close')}</button>
        </header>
      ) : <h3 id={titleId}>{title}</h3>}
      {children}
    </dialog>
  )
}
