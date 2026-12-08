import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icon.tsx'

interface Props {
  open: boolean
  onClose(): void
  title: string
  description?: ReactNode
  children: ReactNode
}

/**
 * A slide-over panel from the right, built on a modal <dialog>: the browser
 * handles focus trapping, Esc, inertness of the page behind and returning
 * focus to the button that opened it. Children stay mounted while closed, so
 * half-typed input survives closing and reopening.
 */
export function Drawer({ open, onClose, title, description, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    else if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-labelledby="drawer-title"
      onClose={onClose}
      // A click on the dialog element itself (not its content) is a click on the backdrop.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="drawer-body">
        <header className="drawer-head">
          <div>
            <h2 id="drawer-title">{title}</h2>
            {description && <p className="muted small">{description}</p>}
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
