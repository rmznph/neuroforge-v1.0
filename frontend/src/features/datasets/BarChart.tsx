import { Histogram } from '../../components/charts/Histogram'
import type { Column } from '../../types/dataset'
import { formatNumber } from '../../utils/format'

/** Distribution of one column: a histogram for numbers, value counts for categories. */
export function BarChart({ column }: { column: Column }) {
  const histogram = column.statistics?.histogram
  if (histogram && histogram.counts.length > 0) {
    return <Histogram label={`Гистограмма столбца ${column.name}`} {...histogram} />
  }

  const bars = column.top_values.map(({ value, count }) => ({
    label: typeof value === 'number' ? formatNumber(value) : value,
    count,
  }))
  if (bars.length === 0) return <p className="text-ash">В столбце нет значений.</p>
  const max = Math.max(1, ...bars.map(({ count }) => count))
  const hidden = column.unique - bars.length
  return (
    <>
      <ul className="space-y-1.5 text-sm">
        {bars.map(({ label, count }) => (
          <li key={label} className="grid grid-cols-[8rem_1fr_4rem] items-center gap-3">
            <span className="truncate" title={label}>
              {label}
            </span>
            <span
              className="h-3 rounded-r bg-steel"
              style={{ width: `${Math.max(0.5, (count / max) * 100)}%` }}
            />
            <span className="text-right text-ash tabular-nums">{count}</span>
          </li>
        ))}
      </ul>
      {hidden > 0 && <p className="mt-2 text-sm text-ash">И ещё значений: {hidden}</p>}
    </>
  )
}
