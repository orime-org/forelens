import { useLayoutEffect, useRef, type JSX, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface Props {
  title: string
  className?: string
  testId: string
  // Called for Esc, a click on the backdrop and the close button; a dialog that must be answered passes undefined.
  onClose?: (() => void) | undefined
  footer?: ReactNode
  children: ReactNode
}

// A modal over the window: the platform <dialog> gives the top layer, Esc, the backdrop and focus return.
export function Dialog({ title, className, testId, onClose, footer, children }: Props): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  // Before the effects of what is inside, which measure and scroll it.
  useLayoutEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={`dialog ${className ?? ''}`}
      data-testid={testId}
      onCancel={(e) => {
        // Esc in a dialog opened from this one, or a file picker left without a choice, reaches here too.
        if (e.target !== ref.current) return
        e.preventDefault()
        onClose?.()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose?.()
      }}
    >
      <h2 className="dialog-title">
        {title}
        {onClose && (
          <button className="icon-button" data-testid="dialog-x" tabIndex={-1} onClick={onClose}>
            <X />
          </button>
        )}
      </h2>
      <div className="dialog-body">{children}</div>
      {footer && <div className="dialog-footer">{footer}</div>}
    </dialog>
  )
}
