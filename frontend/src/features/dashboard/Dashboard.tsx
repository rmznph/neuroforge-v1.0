import { useQuery } from '@tanstack/react-query'
import { ItemList } from '../../components/ui/ItemList'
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
    <dl aria-label="Сводка" className="mt-12 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-seam/60 pt-8 sm:grid-cols-3 lg:grid-cols-6">
      {items.map(([name, value]) => (
        <div key={name}>
          <dt className="text-sm text-ash">{name}</dt>
          <dd className="mt-0.5 text-xl font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function describeResult(run: TrainingRun): string {
  const { key, name, format } = METRICS[run.task][0]!
  const value = run.metrics?.validation?.[key]
  if (run.status !== 'completed' || value == null) return STATUS_NAMES[run.status]
  return `${name} на валидации ${format(value)}`
}

type RunListProps = {
  title: string
  runs: TrainingRun[]
  detail?: (run: TrainingRun) => string
}

export function RunList({ title, runs, detail = describeResult }: RunListProps) {
  if (runs.length === 0) return null
  return (
    <section className="mt-12">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      <ItemList
        items={runs.map((run) => ({
          id: run.id,
          to: `/training/${run.id}`,
          title: (
            <>
              {runTitle(run)}
              <span className="font-normal text-ash">, {run.model_name}</span>
            </>
          ),
          note: detail(run),
          aside: time.format(new Date(run.created_at)),
        }))}
      />
    </section>
  )
}

export function LatestRuns({ board }: { board: Board }) {
  return (
    <>
      <RunList title="Последние запуски" runs={board.latest} />
      <RunList
        title="Последние ошибки"
        runs={board.failed}
        detail={(run) => run.error ?? STATUS_NAMES.failed}
      />
    </>
  )
}
