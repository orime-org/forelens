import { useLayoutEffect, useRef, type JSX, type MouseEvent, type ReactNode } from 'react'
import { ChevronLeft, X } from 'lucide-react'

interface Props {
  title: string
  className?: string
  testId: string
  // Called for Esc, a click on the backdrop and the close button; a dialog that must be answered passes undefined.
  onClose?: (() => void) | undefined
  // To what was shown in it before, where there is something: a button before the title, and Esc.
  back?: { label: string; go: () => void } | undefined
  footer?: ReactNode
  children: ReactNode
}

// A modal over the window: the platform <dialog> gives the top layer, Esc, the backdrop and focus return.
export function Dialog({ title, className, testId, onClose, back, footer, children }: Props): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null)
  // Where the button went down: text marked from a field to beyond the dialog ends with a click on the backdrop too.
  const pressed = useRef(false)
  const onBackdrop = (e: MouseEvent): boolean => {
    if (e.target !== ref.current) return false
    const b = ref.current!.getBoundingClientRect()
    return e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom
  }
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
        if (back) back.go()
        else onClose?.()
      }}
      onPointerDown={(e) => {
        pressed.current = onBackdrop(e)
      }}
      onClick={(e) => {
        if (pressed.current && onBackdrop(e)) onClose?.()
      }}
    >
      <h2 className="dialog-title">
        {back && (
          <button className="dialog-back" data-testid="dialog-back" onClick={back.go}>
            <ChevronLeft />
            {back.label}
          </button>
        )}
        <span>{title}</span>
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
