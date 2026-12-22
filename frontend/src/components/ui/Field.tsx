import { useId, type ComponentProps } from 'react'

type Common = { label: string; hint?: string; error?: string }
type Props = Common &
  (
    | ({ multiline?: false } & ComponentProps<'input'>)
    | ({ multiline: true } & ComponentProps<'textarea'>)
  )

export function Field({ label, hint, error, ...control }: Props) {
  const id = useId()
  const note = error ?? hint
  const shared = {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': note ? `${id}-note` : undefined,
    className: `w-full rounded-md border bg-plate px-3 py-2 ${error ? 'border-alarm' : 'border-seam'}`,
  }

  let input
  if (control.multiline) {
    const { multiline: _, ...props } = control
    input = <textarea rows={3} {...props} {...shared} />
  } else {
    const { multiline: _, ...props } = control
    input = <input {...props} {...shared} />
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {input}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? 'text-alarm' : 'text-ash'}`}>
          {note}
        </p>
      )}
    </div>
  )
}
