import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { getDashboard } from '../../services/registry'
import type { TrainingRun } from '../../types/training'
import { formatCount, formatDuration } from '../../utils/format'
import { isActive, METRICS, runTitle, STATUS_NAMES } from '../training/labels'

const time = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })

export function useDashboard() {
  return useQuery({
    queryKey: ['dashboard'],
    queryFn: getDashboard,
    refetchInterval: ({ state }) => (state.data?.latest.some(isActive) ? 3000 : false),
  }).data
}

type Board = NonNullable<ReturnType<typeof useDashboard>>

export function Totals({ board }: { board: Board }) {
  const items: [string, string][] = [
    ['Проекты', formatCount(board.projects)],
    ['Датасеты', formatCount(board.datasets)],
    ['Запуски обучения', formatCount(board.runs)],
    ['Обученные модели', formatCount(board.saved_models)],
    ['Пройдено эпох', formatCount(board.epochs)],
    ['Время обучения', board.seconds ? formatDuration(board.seconds) : '—'],
  ]
  return (
    <dl aria-label="Сводка" className="mb-10 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
      {items.map(([name, value]) => (
        <div key={name}>
          <dt className="text-sm text-ash">{name}</dt>
          <dd className="mt-0.5 text-xl font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function result(run: TrainingRun): string {
  const { key, name, format } = METRICS[run.task][0]!
  const value = run.metrics?.validation?.[key]
  if (run.status !== 'completed' || value == null) return STATUS_NAMES[run.status]
  return `${name} на валидации ${format(value)}`
}

function RunList({ title, runs, detail }: {
  title: string
  runs: TrainingRun[]
  detail: (run: TrainingRun) => string
}) {
  if (runs.length === 0) return null
  return (
    <section className="mt-12">
      <h2 className="mb-4 text-xl font-semibold">{title}</h2>
      <ul className="divide-y divide-seam/60 border-y border-seam/60">
        {runs.map((run) => (
          <li key={run.id}>
            <Link
              to={`/training/${run.id}`}
              className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-2 py-3 hover:bg-plate"
            >
              <span className="min-w-0 wrap-anywhere">
                <span className="font-medium">{runTitle(run)}</span>
                <span className="text-ash">, {run.model_name}</span>
                <span className="block text-sm">{detail(run)}</span>
              </span>
              <span className="text-sm text-ash tabular-nums">
                {time.format(new Date(run.created_at))}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function LatestRuns({ board }: { board: Board }) {
  return (
    <>
      <RunList title="Последние запуски" runs={board.latest} detail={result} />
      <RunList
        title="Последние ошибки"
        runs={board.failed}
        detail={(run) => run.error ?? STATUS_NAMES.failed}
      />
    </>
  )
}
