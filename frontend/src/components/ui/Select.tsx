import type { ComponentProps } from 'react'

type Props<T extends string> = Omit<ComponentProps<'select'>, 'value' | 'onChange'> & {
  value: T
  options: readonly (readonly [value: T, label: string])[]
  onChange: (value: T) => void
}

export function Select<T extends string>({ value, options, onChange, ...props }: Props<T>) {
  return (
    <select
      {...props}
      value={value}
      onChange={(event) => {
        const option = options.find(([candidate]) => candidate === event.target.value)
        if (option) onChange(option[0])
      }}
      className="min-w-0 max-w-full rounded-lg border border-seam bg-ink/60 px-2 py-1.5 transition-colors hover:not-disabled:border-ash/60"
    >
      {options.map(([option, label]) => (
        <option key={option} value={option}>
          {label}
        </option>
      ))}
    </select>
  )
}
