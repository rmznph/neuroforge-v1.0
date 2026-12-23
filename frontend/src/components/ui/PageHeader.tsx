import type { ReactNode } from 'react'

type Props = { title: string; text?: ReactNode; children?: ReactNode }

/** The name of the page with its actions on the right. */
export function PageHeader({ title, text, children }: Props) {
  return (
    <div className="mb-8">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <h1 className="min-w-0 text-2xl font-bold wrap-anywhere">{title}</h1>
        {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
      </div>
      {text && <div className="mt-2 max-w-prose text-ash wrap-anywhere">{text}</div>}
    </div>
  )
}
