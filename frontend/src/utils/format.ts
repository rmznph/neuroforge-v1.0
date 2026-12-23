const integer = new Intl.NumberFormat('ru')
const short = new Intl.NumberFormat('ru', { maximumSignificantDigits: 4 })
const exponent = new Intl.NumberFormat('ru', { notation: 'scientific', maximumFractionDigits: 2 })

export const formatCount = (value: number) => integer.format(value)

/** A measured value: short, but still readable when very large or very small. */
export function formatNumber(value: number | null): string {
  if (value === null) return '—'
  const size = Math.abs(value)
  if (size !== 0 && (size >= 1e9 || size < 1e-4)) return exponent.format(value)
  return Number.isInteger(value) ? integer.format(value) : short.format(value)
}

/** A cell of the original table. Not grouped or rounded, so codes and years stay as they are. */
export const formatCell = (value: string | number | null) => (value === null ? '' : String(value))

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 ** 2) return `${short.format(bytes / 1024)} КБ`
  return `${short.format(bytes / 1024 ** 2)} МБ`
}

const plural = new Intl.PluralRules('ru')

/** formatPlural(2, 'строка', 'строки', 'строк') → '2 строки' */
export function formatPlural(count: number, one: string, few: string, many: string): string {
  const form = plural.select(count)
  return `${formatCount(count)} ${form === 'one' ? one : form === 'few' ? few : many}`
}

export const formatRows = (count: number) => formatPlural(count, 'строка', 'строки', 'строк')
