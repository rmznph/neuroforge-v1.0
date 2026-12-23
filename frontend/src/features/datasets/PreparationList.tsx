import { useQuery } from '@tanstack/react-query'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { buttonClass } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { describeError } from '../../services/api'
import { listPreparations } from '../../services/datasets'
import type { Preparation, PreparationReport } from '../../types/dataset'
import { formatCount, formatRows } from '../../utils/format'

const timeFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' })
const SPLITS = [
  ['train', 'Обучающая'],
  ['validation', 'Валидационная'],
  ['test', 'Тестовая'],
] as const
const MAX_CLASS_COLUMNS = 10

function Report({ report }: { report: PreparationReport }) {
  const removed = [
    ['без целевого значения', report.rows_removed.missing_target],
    ['повторы', report.rows_removed.duplicates],
    ['с пропусками', report.rows_removed.missing_features],
  ] as const
  const removedText = removed
    .filter(([, count]) => count > 0)
    .map(([reason, count]) => `${reason}: ${formatCount(count)}`)
    .join(', ')
  const classes = (report.classes ?? []).slice(0, MAX_CLASS_COLUMNS)
  const hiddenClasses = (report.classes?.length ?? 0) - classes.length

  return (
    <div className="space-y-4 pt-4 text-sm">
      <p>
        Было {formatRows(report.rows_total)}.{' '}
        {removedText ? `Удалено: ${removedText}.` : 'Все строки сохранены.'}
      </p>
      <p>
        Признаков выбрано: {formatCount(report.input_features)}. Чисел на входе сети:{' '}
        {formatCount(report.output_features)}.
      </p>
      <div className="overflow-x-auto">
        <table>
          <thead className="text-ash">
            <tr>
              <th className="py-1 pr-6 text-left font-medium">Выборка</th>
              <th className="py-1 pr-6 text-right font-medium">Строк</th>
              {classes.map((name) => (
                <th key={name} className="max-w-40 truncate py-1 pr-6 text-right font-medium">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SPLITS.map(([key, label]) => (
              <tr key={key}>
                <td className="py-1 pr-6">{label}</td>
                <td className="py-1 pr-6 text-right tabular-nums">
                  {formatCount(report.splits[key].rows)}
                </td>
                {classes.map((name, index) => (
                  <td key={name} className="py-1 pr-6 text-right tabular-nums">
                    {formatCount(report.splits[key].classes?.[index] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {hiddenClasses > 0 && <p className="text-ash">Не показано классов: {hiddenClasses}</p>}
      {report.warnings.map((warning) => (
        <p key={warning} className="text-amber">
          {warning}
        </p>
      ))}
      <details>
        <summary className="cursor-pointer text-ash">Что получит сеть на входе</summary>
        <p className="mt-2 max-w-prose wrap-anywhere">
          {report.output_names.join(', ')}
          {report.output_features > report.output_names.length && ' и другие'}
        </p>
      </details>
    </div>
  )
}

const STATUS = { processing: 'Готовим…', ready: 'Готово', failed: 'Не удалось' }

function Item({ preparation }: { preparation: Preparation }) {
  const { config, status, error, report, created_at } = preparation
  return (
    <>
      <p className="flex flex-wrap justify-between gap-x-6">
        <span className={`font-medium ${status === 'failed' ? 'text-alarm' : ''}`}>
          {STATUS[status]}: {config.target}
        </span>
        <span className="text-sm text-ash">{timeFormat.format(new Date(created_at))}</span>
      </p>
      {error && <p className="mt-2 text-sm">{error}</p>}
      {report && <Report report={report} />}
    </>
  )
}

export function PreparationList({ datasetId, projectId }: { datasetId: string; projectId: string }) {
  const preparations = useQuery({
    queryKey: ['preparations', datasetId],
    queryFn: () => listPreparations(datasetId),
    refetchInterval: ({ state }) =>
      state.data?.some(({ status }) => status === 'processing') ? 1000 : false,
  })

  if (preparations.isError) return <ErrorMessage>{describeError(preparations.error)}</ErrorMessage>
  if (!preparations.data?.length) return null
  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-lg font-semibold">Подготовленные выборки</h2>
        {preparations.data.some(({ status }) => status === 'ready') && (
          <Link to={`/projects/${projectId}/models?new`} className={buttonClass()}>
            Собрать сеть <ArrowRight size={18} aria-hidden />
          </Link>
        )}
      </div>
      <ul className="divide-y divide-seam/50 rounded-xl border border-seam/60 bg-plate/60">
        {preparations.data.map((preparation) => (
          <li key={preparation.id} className="px-4 py-4">
            <Item preparation={preparation} />
          </li>
        ))}
      </ul>
    </section>
  )
}
