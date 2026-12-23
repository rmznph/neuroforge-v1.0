import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

type Item = { id: string; to: string; title: ReactNode; note?: ReactNode; aside?: ReactNode }

/** Rows that lead to other pages. */
export function ItemList({ items }: { items: Item[] }) {
  return (
    <ul className="divide-y divide-seam/50 overflow-hidden rounded-xl border border-seam/60 bg-plate/60">
      {items.map(({ id, to, title, note, aside }) => (
        <li key={id}>
          <Link
            to={to}
            className="group flex items-center gap-4 px-4 py-3.5 -outline-offset-2 transition-colors hover:bg-raise/60"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{title}</span>
              {note && <span className="block truncate text-sm text-ash">{note}</span>}
              {aside && <span className="mt-0.5 block text-sm text-ash sm:hidden">{aside}</span>}
            </span>
            {aside && (
              <span className="hidden shrink-0 text-sm text-ash tabular-nums sm:block">{aside}</span>
            )}
            <ChevronRight size={18} aria-hidden className="shrink-0 text-ash" />
          </Link>
        </li>
      ))}
    </ul>
  )
}
