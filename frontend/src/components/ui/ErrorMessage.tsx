import { CircleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex max-w-prose items-start gap-2 text-alarm">
      <CircleAlert size={18} aria-hidden className="mt-0.5 shrink-0" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </p>
  )
}
