import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import './modal.css'

type ModalProps = {
  title: string
  /** For a modal that needs another width. */
  className?: string
  onClose: () => void
  children: ReactNode
}

/**
 * Native modal dialog: the browser keeps the focus inside it, focuses the first
 * control when it opens and gives the focus back when it closes. Mount it to
 * open and unmount it to close.
 */
export default function Modal({ title, className, onClose, children }: ModalProps) {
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
      <h3 id={titleId}>{title}</h3>
      {children}
    </dialog>
  )
}
