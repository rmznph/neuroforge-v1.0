import { useId, type ComponentProps } from 'react'
import type { TermId } from '../help/glossary'
import { Term } from '../help/Term'

type Common = { label: string; hint?: string; error?: string; term?: TermId }
type Props = Common &
  (
    | ({ multiline?: false } & ComponentProps<'input'>)
    | ({ multiline: true } & ComponentProps<'textarea'>)
  )

/** The label stands apart from the question mark, so that its text is only the name of the field. */
export function Label({ htmlFor, text, term }: { htmlFor: string; text: string; term?: TermId }) {
  return (
    <div className="mb-1.5 flex items-center gap-1.5 text-sm font-medium">
      <label htmlFor={htmlFor} className="min-w-0 wrap-anywhere">
        {text}
      </label>
      {term && <Term id={term} />}
    </div>
  )
}

export function Field({ label, hint, error, term, ...control }: Props) {
  const id = useId()
  const note = error ?? hint
  const shared = {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': note ? `${id}-note` : undefined,
    className: `w-full rounded-lg border bg-ink/60 px-3 py-2 transition-colors placeholder:text-ash/70 hover:not-read-only:border-ash/60 read-only:text-ash ${error ? 'border-alarm' : 'border-seam'}`,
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
    <div className="min-w-0">
      <Label htmlFor={id} text={label} term={term} />
      {input}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? 'text-alarm' : 'text-ash'}`}>
          {note}
        </p>
      )}
    </div>
  )
}
