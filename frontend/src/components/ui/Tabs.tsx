import { Link, useSearchParams } from 'react-router'

type Props<T extends string> = { label: string; tabs: readonly (readonly [T, string])[] }

/** The open tab is in the address, so it survives a reload and the Back button works. */
export function useTab<T extends string>(tabs: Props<T>['tabs']): T {
  const [params] = useSearchParams()
  return tabs.find(([key]) => key === params.get('tab'))?.[0] ?? tabs[0]![0]
}

export function Tabs<T extends string>({ label, tabs }: Props<T>) {
  const active = useTab(tabs)
  return (
    <nav aria-label={label} className="mb-8 flex gap-3.5 overflow-x-auto border-b border-seam/60 text-sm sm:gap-6 sm:text-base">
      {tabs.map(([key, name], index) => (
        <Link
          key={key}
          to={index === 0 ? '?' : `?tab=${key}`}
          replace
          preventScrollReset
          aria-current={active === key ? 'page' : undefined}
          className={`-mb-px shrink-0 border-b-2 px-0.5 py-2.5 font-medium ${active === key ? 'border-teal' : 'border-transparent text-ash hover:text-chalk'}`}
        >
          {name}
        </Link>
      ))}
    </nav>
  )
}
