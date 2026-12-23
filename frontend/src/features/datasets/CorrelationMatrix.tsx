import { useState } from 'react'
import type { Profile } from '../../types/dataset'
import { formatNumber } from '../../utils/format'

type Props = { correlation: NonNullable<Profile['correlation']> }

function cellColor(value: number | null): string {
  if (value === null) return 'transparent'
  const pole = value < 0 ? 'var(--color-bronze)' : 'var(--color-steel)'
  return `color-mix(in oklab, ${pole} ${Math.round(Math.abs(value) * 100)}%, var(--color-plate))`
}

export function CorrelationMatrix({ correlation: { columns, values } }: Props) {
  const [active, setActive] = useState<[row: number, column: number] | null>(null)
  const value = active ? (values[active[0]]?.[active[1]] ?? null) : null

  return (
    <div onPointerLeave={() => setActive(null)}>
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-0.5 text-sm">
          <caption className="sr-only">Корреляция числовых столбцов</caption>
          <thead>
            <tr>
              <td />
              {columns.map((name) => (
                <th key={name} scope="col" className="h-28 align-bottom font-normal text-ash">
                  <span
                    title={name}
                    className="mx-auto block max-h-28 rotate-180 truncate [writing-mode:vertical-rl]"
                  >
                    {name}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {columns.map((name, row) => (
              <tr key={name}>
                <th
                  scope="row"
                  title={name}
                  className="max-w-40 truncate pr-2 text-right font-normal text-ash"
                >
                  {name}
                </th>
                {values[row]?.map((cell, column) => (
                  <td
                    key={columns[column]}
                    onPointerEnter={() => setActive([row, column])}
                    onPointerDown={() => setActive([row, column])}
                    className="size-11 min-w-11 rounded-sm text-center text-xs tabular-nums"
                    style={{
                      backgroundColor: cellColor(cell),
                      color: Math.abs(cell ?? 0) > 0.6 ? 'var(--color-graphite)' : undefined,
                    }}
                  >
                    {cell === null ? '—' : cell.toFixed(2).replace('.', ',')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 min-h-5 text-sm text-ash">
        {active
          ? `${columns[active[0]]} и ${columns[active[1]]}: ${formatNumber(value)}`
          : 'Синий: растут вместе. Бронзовый: один растёт, другой падает. Серый: связи почти нет.'}
      </p>
    </div>
  )
}
