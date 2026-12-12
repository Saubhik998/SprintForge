import { useEffect, useId, useRef, type ReactNode } from 'react'
import { AlertCircle, Hexagon, X } from 'lucide-react'

export function Logo() {
  return (
    <span className="logo">
      <span className="logo-mark">
        <Hexagon size={23} strokeWidth={2.5} />
        <span />
      </span>
      SprintForge<span className="logo-dot">.</span>
    </span>
  )
}
export function ErrorMessage({ error }: { error: unknown }) {
  return error ? (
    <div className="error" role="alert">
      <AlertCircle size={17} />
      <span>
        {error instanceof Error
          ? error.message
          : 'Something went wrong. Please try again.'}
      </span>
    </div>
  ) : null
}
export function Loading() {
  return (
    <div className="loading" role="status">
      <span className="spinner" />
      Loading your workspace…
    </div>
  )
}
export function Empty({
  icon,
  title,
  children,
}: {
  icon?: ReactNode
  title: string
  children: ReactNode
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon ?? <Hexagon size={27} />}</div>
      <h3>{title}</h3>
      <div className="muted">{children}</div>
    </div>
  )
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current!
    const previous = document.activeElement as HTMLElement
    dialog.showModal()
    return () => {
      dialog.close()
      previous?.focus()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'modal wide' : 'modal'}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      aria-labelledby={titleId}
    >
      <div className="modal-head">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Confirm({
  title,
  text,
  onClose,
  onConfirm,
  busy,
}: {
  title: string
  text: string
  onClose: () => void
  onConfirm: () => void
  busy: boolean
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="muted">{text}</p>
      <div className="modal-actions">
        <button onClick={onClose} className="button secondary">
          Cancel
        </button>
        <button className="button danger" disabled={busy} onClick={onConfirm}>
          {busy ? 'Working…' : 'Confirm'}
        </button>
      </div>
    </Modal>
  )
}
