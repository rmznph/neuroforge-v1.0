import { useState } from 'react'
import type { Column, DatasetContent } from '../../types/dataset'
import { formatCell, formatCount, formatNumber } from '../../utils/format'
import { BarChart } from './BarChart'
import { CorrelationMatrix } from './CorrelationMatrix'

const headCell = 'px-3 py-2 text-left font-medium whitespace-nowrap text-ash'
const numberCell = 'px-3 py-2 text-right tabular-nums whitespace-nowrap'

const STATISTICS = [
  ['min', 'Минимум'],
  ['max', 'Максимум'],
  ['mean', 'Среднее'],
  ['median', 'Медиана'],
  ['std', 'Ст. отклонение'],
  ['outliers', 'Выбросы'],
] as const

const typeName = ({ kind, integer }: Column) =>
  kind === 'categorical' ? 'Категории' : integer ? 'Целые числа' : 'Числа'

export function DataOverview({ content: { profile, preview } }: { content: DatasetContent }) {
  const [selected, setSelected] = useState(0)
  const column = profile.columns[selected]
  const totals = [
    ['Строк', profile.rows],
    ['Столбцов', profile.columns.length],
    ['Пропусков', profile.missing],
    ['Повторяющихся строк', profile.duplicates],
  ] as const

  return (
    <div className="space-y-12">
      <dl className="flex flex-wrap gap-x-12 gap-y-4">
        {totals.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-ash">{label}</dt>
            <dd className="text-2xl font-semibold">{formatCount(value)}</dd>
          </div>
        ))}
      </dl>

      <section>
        <h2 className="mb-1 text-lg font-semibold">Столбцы</h2>
        <p className="mb-4 text-ash">Нажмите на название, чтобы увидеть распределение значений.</p>
        <div className="max-h-96 overflow-auto rounded-xl border border-seam/60 bg-plate/60">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-plate">
              <tr>
                <th className={headCell}>Название</th>
                <th className={headCell}>Тип</th>
                <th className={`${headCell} text-right`}>Пропуски</th>
                <th className={`${headCell} text-right`}>Уникальных</th>
                {STATISTICS.map(([key, label]) => (
                  <th key={key} className={`${headCell} text-right`}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {profile.columns.map((item, index) => (
                <tr
                  key={item.name}
                  className={`border-t border-seam/60 ${index === selected ? 'bg-raise/70' : ''}`}
                >
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      aria-pressed={index === selected}
                      onClick={() => setSelected(index)}
                      className={`max-w-60 truncate text-left underline decoration-seam underline-offset-4 hover:decoration-chalk ${index === selected ? 'font-semibold text-teal' : ''}`}
                    >
                      {item.name}
                    </button>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{typeName(item)}</td>
                  <td className={numberCell}>{formatCount(item.missing)}</td>
                  <td className={numberCell}>{formatCount(item.unique)}</td>
                  {STATISTICS.map(([key]) => (
                    <td key={key} className={numberCell}>
                      {item.statistics ? formatNumber(item.statistics[key]) : ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {column && (
          <div className="mt-6 max-w-xl">
            <h3 className="mb-3 font-medium wrap-anywhere">Распределение: {column.name}</h3>
            <BarChart key={column.name} column={column} />
          </div>
        )}
      </section>

      {profile.correlation && (
        <section>
          <h2 className="mb-4 text-lg font-semibold">Связь числовых столбцов</h2>
          <CorrelationMatrix correlation={profile.correlation} />
        </section>
      )}

      <section>
        <h2 className="mb-4 text-lg font-semibold">Первые строки</h2>
        <div className="max-h-96 overflow-auto rounded-xl border border-seam/60 bg-plate/60">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-plate">
              <tr>
                {preview.columns.map((name) => (
                  <th key={name} className={headCell}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-t border-seam/60">
                  {row.map((value, index) => (
                    <td key={index} className="max-w-60 truncate px-3 py-2">
                      {value === null ? <span className="text-ash">пусто</span> : formatCell(value)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
