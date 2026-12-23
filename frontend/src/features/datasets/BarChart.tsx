import { useState } from 'react'
import type { Column } from '../../types/dataset'
import { formatNumber, formatRows } from '../../utils/format'

type Bar = { label: string; count: number }

function toBars({ statistics, top_values }: Column): { bars: Bar[]; isHistogram: boolean } {
  const { counts = [], edges = [] } = statistics?.histogram ?? {}
  if (counts.length > 0) {
    const bars = counts.map((count, index) => ({
      label: `от ${formatNumber(edges[index] ?? null)} до ${formatNumber(edges[index + 1] ?? null)}`,
      count,
    }))
    return { bars, isHistogram: true }
  }
  const bars = top_values.map(({ value, count }) => ({
    label: typeof value === 'number' ? formatNumber(value) : value,
    count,
  }))
  return { bars, isHistogram: false }
}

/** Distribution of one column: a histogram for numbers, value counts for categories. */
export function BarChart({ column }: { column: Column }) {
  const { bars, isHistogram } = toBars(column)
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(1, ...bars.map(({ count }) => count))

  if (bars.length === 0) return <p className="text-ash">В столбце нет значений.</p>

  if (!isHistogram) {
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

  const current = active === null ? null : bars[active]
  const { statistics } = column
  return (
    <figure onPointerLeave={() => setActive(null)}>
      <div
        role="img"
        aria-label={`Гистограмма столбца ${column.name}`}
        className="flex h-40 border-b border-seam"
      >
        {bars.map(({ label, count }, index) => (
          <div
            key={label + index}
            onPointerEnter={() => setActive(index)}
            onPointerDown={() => setActive(index)}
            className="flex flex-1 items-end px-px"
          >
            <div
              className={`w-full rounded-t ${active === index ? 'bg-chalk' : 'bg-steel'}`}
              style={{ height: count ? `max(2px, ${(count / max) * 100}%)` : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-sm text-ash tabular-nums">
        <span>{formatNumber(statistics?.min ?? null)}</span>
        <span>{formatNumber(statistics?.max ?? null)}</span>
      </div>
      <figcaption className="mt-2 min-h-5 text-sm text-ash">
        {current
          ? `${current.label}: ${formatRows(current.count)}`
          : `Самый высокий столбик: ${formatRows(max)}`}
      </figcaption>
    </figure>
  )
}
