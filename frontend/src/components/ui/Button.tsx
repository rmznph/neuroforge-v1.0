import type { ComponentProps } from 'react'

const BASE =
  'press inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium disabled:opacity-50 disabled:cursor-default'

const VARIANTS = {
  primary: 'bg-teal text-ink hover:not-disabled:bg-teal/85',
  secondary: 'border border-seam bg-raise/60 hover:not-disabled:bg-raise',
  quiet: 'text-ash hover:not-disabled:bg-raise hover:not-disabled:text-chalk',
  danger: 'border border-alarm/50 text-alarm hover:not-disabled:bg-alarm/10',
}
const SIZES = { small: 'px-3 py-1.5 text-sm', normal: 'px-4 py-2', icon: 'size-9' }

type Look = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES }

/** The same look for buttons and for links that act as buttons. */
export const buttonClass = ({ variant = 'primary', size = 'normal' }: Look = {}) =>
  `${BASE} ${VARIANTS[variant]} ${SIZES[size]}`

type Props = ComponentProps<'button'> & Look

export function Button({ variant, size, type = 'button', className = '', ...props }: Props) {
  return (
    <button {...props} type={type} className={`${buttonClass({ variant, size })} ${className}`} />
  )
}
