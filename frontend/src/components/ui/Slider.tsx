import type { CSSProperties } from 'react'

type Props = {
  /** The visible label belongs to the number field beside the slider. */
  label: string
  value: number
  min: number
  max: number
  step: number
  /** What a screen reader says instead of the bare number. */
  valueText?: string
  onChange: (value: number) => void
}

export function Slider({ label, value, min, max, step, valueText, onChange }: Props) {
  const filled = Math.max(0, Math.min(1, (value - min) / (max - min || 1)))
  return (
    <input
      type="range"
      aria-label={label}
      aria-valuetext={valueText}
      className="slider"
      style={{ '--filled': `${filled * 100}%` } as CSSProperties}
      {...{ min, max, step, value }}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  )
}
