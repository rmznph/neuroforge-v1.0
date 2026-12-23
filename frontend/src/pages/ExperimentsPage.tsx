import { useQuery } from '@tanstack/react-query'
import { FlaskConical } from 'lucide-react'
import { useId, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button, buttonClass } from '../components/ui/Button'
import { EmptyState, LoadingList } from '../components/ui/EmptyState'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { PageHeader } from '../components/ui/PageHeader'
import { Select } from '../components/ui/Select'
import { isActive, METRICS, runTitle, STATUS_NAMES } from '../features/training/labels'
import { describeError } from '../services/api'
import { listProjectRuns } from '../services/training'
import { useSetPlace } from '../stores/place'
import type { TrainingRun } from '../types/training'
import { formatDuration } from '../utils/format'

const time = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })
const MAX_COMPARED = 4

type GroupProps = {
  /** Runs on the same data, so their results can be compared. */
  runs: TrainingRun[]
  selected: TrainingRun[]
  onToggle: (run: TrainingRun) => void
}

function RunGroup({ runs, selected, onToggle }: GroupProps) {
  const id = useId()
  const { task, data, preparation_id } = runs[0]!
  const [key, setKey] = useState(METRICS[task][0]!.key)
  const metric = METRICS[task].find((item) => item.key === key)!
  const value = (run: TrainingRun) => run.metrics?.validation?.[key] ?? null
  // Runs without results stay at the end, the latest first.
  const sorted = [...runs].sort((a, b) => {
    const [first, second] = [value(a), value(b)]
    if (first === null || second === null) return Number(first === null) - Number(second === null)
    return metric.isLowerBetter ? first - second : second - first
  })
  // The first one after sorting. Equal results are equally good.
  const best = value(sorted[0]!)

  return (
    <section className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 className="text-lg font-semibold wrap-anywhere">
          {data.dataset}, столбец «{data.target}»
        </h2>
        <div className="flex items-center gap-3">
          <label htmlFor={id} className="text-sm text-ash">
            Лучшие по метрике
          </label>
          <Select
            id={id}
            value={key}
            options={METRICS[task].map((item) => [item.key, item.name] as const)}
            onChange={setKey}
          />
        </div>
      </div>
      {!preparation_id && <p className="mb-3 text-sm text-ash">Эти данные удалены.</p>}
      <div className="overflow-x-auto rounded-xl border border-seam/60 bg-plate/60">
        <table className="w-full text-sm">
          <thead className="text-left text-ash">
            <tr>
              <th className="py-2.5 pr-3 pl-4">
                <span className="sr-only">Выбрать</span>
              </th>
              <th className="py-2 pr-4 font-medium">Запуск</th>
              <th className="px-3 text-right font-medium">{metric.name} на валидации</th>
              <th className="px-3 font-medium">Модель</th>
              <th className="px-3 text-right font-medium">Эпох</th>
              <th className="px-3 text-right font-medium">Время</th>
              <th className="px-3 pr-4 font-medium">Начат</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-seam/50 border-t border-seam/50">
            {sorted.map((run) => {
              const isSelected = selected.some((item) => item.id === run.id)
              const result = value(run)
              return (
                <tr key={run.id} className="whitespace-nowrap hover:bg-raise/50">
                  <td className="py-3 pr-3 pl-4">
                    <input
                      type="checkbox"
                      className="block"
                      aria-label={`Сравнить: ${runTitle(run)}, ${run.model_name}`}
                      checked={isSelected}
                      disabled={
                        !isSelected &&
                        (selected.length === MAX_COMPARED ||
                          run.epochs_done === 0 ||
                          selected.some((item) => item.task !== task))
                      }
                      onChange={() => onToggle(run)}
                    />
                  </td>
                  <td className="py-3 pr-4">
                    <Link
                      to={`/training/${run.id}`}
                      className="inline-block max-w-56 truncate align-bottom font-medium underline decoration-seam underline-offset-4 hover:decoration-chalk"
                    >
                      {runTitle(run)}
                    </Link>
                    {run.status !== 'completed' && (
                      <span className={run.status === 'failed' ? 'text-alarm' : 'text-ash'}>
                        {' '}
                        {STATUS_NAMES[run.status].toLowerCase()}
                      </span>
                    )}
                  </td>
                  <td className="px-3 text-right tabular-nums">
                    {result !== null && result === best && (
                      <span className="mr-2 text-teal">лучший</span>
                    )}
                    {result === null ? '—' : metric.format(result)}
                  </td>
                  <td className="px-3">
                    <span className="inline-block max-w-44 truncate align-bottom">
                      {run.model_name}
                    </span>
                    , версия {run.version_number}
                  </td>
                  <td className="px-3 text-right tabular-nums">{run.epochs_done}</td>
                  <td className="px-3 text-right tabular-nums">{formatDuration(run.seconds)}</td>
                  <td className="px-3 text-ash tabular-nums">
                    {time.format(new Date(run.created_at))}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** Runs by the data they were trained on. */
export function groupByData(runs: TrainingRun[]): [string, TrainingRun[]][] {
  const groups = new Map<string, TrainingRun[]>()
  for (const run of runs) {
    const { data, task, preparation_id } = run
    const key = preparation_id ?? `deleted ${JSON.stringify([data, task])}`
    groups.set(key, [...(groups.get(key) ?? []), run])
  }
  return [...groups]
}

export function ExperimentsPage() {
  const { projectId = '' } = useParams()
  const navigate = useNavigate()
  useSetPlace({ projectId, section: 'experiments', crumbs: [] }, 'Эксперименты')
  const [selected, setSelected] = useState<TrainingRun[]>([])
  const runs = useQuery({
    queryKey: ['runs', { projectId }],
    queryFn: () => listProjectRuns(projectId),
    refetchInterval: ({ state }) => (state.data?.some(isActive) ? 3000 : false),
  })

  const toggle = (run: TrainingRun) =>
    setSelected((current) =>
      current.some(({ id }) => id === run.id)
        ? current.filter(({ id }) => id !== run.id)
        : [...current, run],
    )

  return (
    <>
      <PageHeader
        title="Эксперименты"
        text={
          runs.data && runs.data.length > 1
            ? `Отметьте от двух до ${MAX_COMPARED} запусков, чтобы увидеть, чем они отличаются.`
            : undefined
        }
      >
        {runs.data && runs.data.length > 1 && (
          <Button
            disabled={selected.length < 2}
            onClick={() => {
              const params = new URLSearchParams(selected.map(({ id }) => ['run', id]))
              void navigate(`/projects/${projectId}/compare?${params}`)
            }}
          >
            Сравнить{selected.length > 0 && `: ${selected.length}`}
          </Button>
        )}
      </PageHeader>

      {runs.isPending && <LoadingList label="Загружаем запуски" />}
      {runs.isError && <ErrorMessage>{describeError(runs.error)}</ErrorMessage>}
      {runs.data?.length === 0 && (
        <EmptyState
          icon={FlaskConical}
          title="Сравнивайте, какая сеть лучше"
          text="Каждый запуск обучения попадает сюда вместе с настройками и результатом. Обучите модель несколько раз по-разному, и станет видно, что помогло."
        >
          <Link to={`/projects/${projectId}/models`} className={buttonClass()}>
            Перейти к моделям
          </Link>
        </EmptyState>
      )}
      {groupByData(runs.data ?? []).map(([key, group]) => (
        <RunGroup key={key} runs={group} selected={selected} onToggle={toggle} />
      ))}
    </>
  )
}
