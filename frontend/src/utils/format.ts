const integer = new Intl.NumberFormat('ru')
const short = new Intl.NumberFormat('ru', { maximumSignificantDigits: 4 })
const tiny = new Intl.NumberFormat('ru', { maximumSignificantDigits: 2 })
const size = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 })
const compact = new Intl.NumberFormat('ru', { notation: 'compact', maximumSignificantDigits: 3 })
const exponent = new Intl.NumberFormat('ru', { notation: 'scientific', maximumFractionDigits: 2 })

export const formatCount = (value: number) => integer.format(value)

/** A measured value: short, but still readable when very large or very small. */
export function formatNumber(value: number | null): string {
  if (value === null) return '—'
  const distance = Math.abs(value)
  if (distance !== 0 && (distance >= 1e15 || distance < 1e-6)) return exponent.format(value)
  if (distance >= 1e9) return compact.format(value)
  if (distance !== 0 && distance < 1e-4) return tiny.format(value)
  return Number.isInteger(value) ? integer.format(value) : short.format(value)
}

/** A number under a neuron: always short, and mostly with the same number of digits. */
export function formatSignal(value: number): string {
  const distance = Math.abs(value)
  if (distance >= 1e15) return exponent.format(value)
  if (distance >= 1000) return compact.format(value)
  return distance < 0.005 ? '0,00' : value.toFixed(2).replace('.', ',').replace('-', '−')
}

/** A cell of the original table. Not grouped or rounded, so codes and years stay as they are. */
export const formatCell = (value: string | number | null) => (value === null ? '' : String(value))

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 ** 2) return `${size.format(bytes / 1024)} КБ`
  return `${size.format(bytes / 1024 ** 2)} МБ`
}

const plural = new Intl.PluralRules('ru')

/** formatPlural(2, 'строка', 'строки', 'строк') → '2 строки' */
export function formatPlural(count: number, one: string, few: string, many: string): string {
  const form = plural.select(count)
  return `${formatCount(count)} ${form === 'one' ? one : form === 'few' ? few : many}`
}

export const formatRows = (count: number) => formatPlural(count, 'строка', 'строки', 'строк')

/** 0.9666 → '96,7%' */
const percent = new Intl.NumberFormat('ru', { style: 'percent', maximumFractionDigits: 1 })
export const formatPercent = (share: number) => percent.format(share)

/** 3725 → '1 ч 2 мин' */
export function formatDuration(seconds: number): string {
  if (seconds < 1) return 'меньше секунды'
  const whole = Math.round(seconds)
  if (whole < 60) return `${whole} с`
  const minutes = Math.floor(whole / 60)
  if (minutes < 60) return whole % 60 ? `${minutes} мин ${whole % 60} с` : `${minutes} мин`
  return `${formatCount(Math.floor(minutes / 60))} ч ${minutes % 60} мин`
}
