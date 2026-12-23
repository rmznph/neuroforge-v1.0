import type { ModelFeature, Row } from '../../types/registry'

const toText = (value: number) => String(value).replace('.', ',')

/** Typical values, so that a prediction can be tried at once. */
export function initialValues(features: ModelFeature[]): Record<string, string> {
  return Object.fromEntries(
    features.map((feature) => [
      feature.name,
      feature.kind === 'numeric'
        ? feature.fill === null
          ? // Without a filler the middle of the known values is as good.
            feature.low === undefined || feature.high === undefined
            ? ''
            : toText(roundTo((feature.low + feature.high) / 2, sliderStep(feature.low, feature.high)))
          : toText(Number(feature.fill.toPrecision(4)))
        : (feature.fill ?? feature.categories[0] ?? ''),
    ]),
  )
}

/** The row for the server and messages for the fields that need attention. */
export function readValues(features: ModelFeature[], values: Record<string, string>) {
  const row: Row = {}
  const errors: Record<string, string> = {}
  for (const { name, kind, fill } of features) {
    const text = (values[name] ?? '').trim()
    if (text === '') {
      row[name] = null
      if (fill === null) errors[name] = 'Заполните это поле'
    } else if (kind === 'categorical') {
      row[name] = text
    } else {
      const number = Number(text.replace(/\s/g, '').replace(',', '.'))
      if (Number.isFinite(number)) row[name] = number
      else errors[name] = 'Введите число'
    }
  }
  return { row, errors }
}

/** A power of ten that gives from 50 to 500 positions between the limits. */
export const sliderStep = (low: number, high: number) =>
  10 ** Math.floor(Math.log10((high - low) / 50 || 1))

/** Without the tails of binary fractions, such as 42.99999999999999 or 0.30000000000000004. */
const clean = (value: number) => Number(value.toPrecision(10))
const roundTo = (value: number, step: number) => clean(Math.round(value / step) * step)

/** Round limits that keep every known value inside. */
export function sliderLimits(low: number, high: number) {
  const step = sliderStep(low, high)
  return {
    step,
    min: clean(Math.floor(clean(low / step)) * step),
    max: clean(Math.ceil(clean(high / step)) * step),
  }
}
