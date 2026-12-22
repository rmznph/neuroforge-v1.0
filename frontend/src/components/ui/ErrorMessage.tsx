import type { ReactNode } from 'react'

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-alarm">
      {children}
    </p>
  )
}
