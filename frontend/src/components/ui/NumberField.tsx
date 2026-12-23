import { useState } from 'react'
import type { TermId } from '../help/glossary'
import { Field } from './Field'

export type Setting = {
  key: string
  label: string
  hint?: string
  term?: TermId
  min: number
  max: number
  integer?: boolean
}

const show = (value: number) => String(value).replace('.', ',')

function parse(text: string, { min, max, integer }: Setting): number | null {
  const value = Number(text.trim().replace(',', '.'))
  const isValid =
    text.trim() !== '' && value >= min && value <= max && (!integer || Number.isInteger(value))
  return isValid ? value : null
}

type Props = { setting: Setting; value: number; onChange: (value: number) => void }

/** A number that may be invalid while it is typed. Only valid values leave the field. */
export function NumberField({ setting, value, onChange }: Props) {
  const [text, setText] = useState(show(value))
  const { min, max, integer, label, hint, term } = setting

  // The value was changed elsewhere, for example fitted to the data.
  const [known, setKnown] = useState(value)
  if (value !== known) {
    setKnown(value)
    if (parse(text, setting) !== value) setText(show(value))
  }

  return (
    <Field
      label={label}
      hint={hint}
      term={term}
      inputMode={integer ? 'numeric' : 'decimal'}
      value={text}
      error={
        parse(text, setting) === null
          ? `Введите ${integer ? 'целое ' : ''}число от ${show(min)} до ${show(max)}`
          : undefined
      }
      onChange={(event) => {
        setText(event.target.value)
        const next = parse(event.target.value, setting)
        if (next !== null) onChange(next)
      }}
    />
  )
}
