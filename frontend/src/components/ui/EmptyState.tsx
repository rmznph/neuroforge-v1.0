import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

type Props = { icon: LucideIcon; title: string; text: string; children?: ReactNode }

/** What will be here, why, and how to start. */
export function EmptyState({ icon: Icon, title, text, children }: Props) {
  return (
    <div className="flex flex-col items-start gap-4 rounded-2xl border border-dashed border-seam px-6 py-10 sm:flex-row sm:gap-6 sm:px-10">
      <span className="grid size-12 shrink-0 place-items-center rounded-full border border-teal/50 text-teal">
        <Icon size={22} aria-hidden />
      </span>
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1.5 max-w-prose text-ash">{text}</p>
        {children && <div className="mt-5 flex flex-wrap gap-3">{children}</div>}
      </div>
    </div>
  )
}

/** Grey rows in place of a list that is being loaded. */
export function LoadingList({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-2">
      {[0, 1, 2].map((row) => (
        <div key={row} className="skeleton h-14" />
      ))}
    </div>
  )
}
