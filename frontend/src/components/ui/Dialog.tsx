import { useEffect, useRef, type ReactNode } from 'react'

type Props = { label: string; className: string; onClose: () => void; children: ReactNode }

/** A window above the page. The browser keeps the focus inside and closes it by Escape. */
export function Dialog({ label, className, onClose, children }: Props) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = box.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog
      ref={box}
      aria-label={label}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
      className={`fixed border border-seam bg-plate text-chalk shadow-panel ${className}`}
    >
      {children}
    </dialog>
  )
}
