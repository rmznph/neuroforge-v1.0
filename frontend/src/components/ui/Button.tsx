import type { ComponentProps } from 'react'

const VARIANTS = {
  primary: 'bg-straw text-graphite hover:bg-straw/85',
  secondary: 'border border-seam hover:bg-plate',
  danger: 'border border-alarm/60 text-alarm hover:bg-alarm/10',
}

type Props = ComponentProps<'button'> & { variant?: keyof typeof VARIANTS }

export function Button({ variant = 'primary', type = 'button', ...props }: Props) {
  return (
    <button
      {...props}
      type={type}
      className={`rounded-md px-4 py-2 font-medium disabled:opacity-60 ${VARIANTS[variant]}`}
    />
  )
}
