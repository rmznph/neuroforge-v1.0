import { useQuery } from '@tanstack/react-query'
import { useId, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { LineChart, type Series } from '../components/charts/LineChart'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Select } from '../components/ui/Select'
import {
  bestIndex,
  describeNetwork,
  describeSettings,
  isActive,
  METRICS,
  runTitle,
  SPLIT_NAMES,
} from '../features/training/labels'
import { describeRunError } from '../features/training/RunForm'
import { compareRuns } from '../services/training'
import type { ComparedRun, Split } from '../types/training'
import { formatDuration, formatNumber, formatPercent } from '../utils/format'

// Checked for colour blindness together. Dashes tell the lines apart without colour.
const STYLES = [
  { color: 'var(--color-steel)' },
  { color: 'var(--color-bronze)', dash: '8 4' },
  { color: '#2fae95', dash: '2 4' },
  { color: '#b5478f', dash: '12 3 2 3' },
]

type HistoryKey = 'train_loss' | 'validation_loss' | 'train_accuracy' | 'validation_accuracy'

/** Put runs of different length on one axis. */
export function alignHistories(histories: ComparedRun['history'][], key: HistoryKey) {
  const epochs = [...new Set(histories.flatMap((items) => items.map(({ epoch }) => epoch)))]
  epochs.sort((a, b) => a - b)
  const values = histories.map((items) => {
    const known = new Map(items.map((item) => [item.epoch, item[key]]))
    return epochs.map((epoch) => known.get(epoch) ?? null)
  })
  return { epochs, values }
}

type Row = { name: string; cells: ReactNode[]; isMarked?: (index: number) => boolean }

function RunTable({ items, rows }: { items: ComparedRun[]; rows: Row[] }) {
  const isOneModel = new Set(items.map(({ run }) => run.model_id)).size === 1
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr>
            <td className="w-44" />
            {items.map(({ run }) => (
              <th key={run.id} scope="col" className="min-w-36 px-3 py-2 align-top font-medium">
                <Link to={`/training/${run.id}`} className="underline wrap-anywhere">
                  {runTitle(run)}
                </Link>
                {!isOneModel && (
                  <span className="block font-normal text-ash wrap-anywhere">
                    {run.model_name}
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-seam/40 border-t border-seam/60">
          {rows.map(({ name, cells, isMarked }) => (
            <tr key={name}>
              <th scope="row" className="py-2 pr-4 align-top font-normal text-ash">
                {name}
              </th>
              {cells.map((cell, i) => (
                <td
                  key={i}
                  className={`px-3 py-2 align-top tabular-nums ${isMarked?.(i) ? 'font-semibold text-straw' : ''}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** All settings by name. A setting that some run does not have is shown as a dash. */
export function settingRows(items: ComparedRun[]): { name: string; cells: string[] }[] {
  const settings = items.map(
    ({ run, architecture }) =>
      new Map([
        ...(describeSettings(run) as [string, string][]),
        ['Сеть', describeNetwork(architecture).join(', ')],
      ]),
  )
  const names = [...new Set(settings.flatMap((item) => [...item.keys()]))]
  return names.map((name) => ({ name, cells: settings.map((item) => item.get(name) ?? '—') }))
}

function Comparison({ items }: { items: ComparedRun[] }) {
  const id = useId()
  const [showsAll, setShowsAll] = useState(false)
  const runs = items.map(({ run }) => run)
  const splits = (['validation', 'test', 'train'] as const).filter((split) =>
    runs.some(({ metrics }) => metrics?.[split]),
  )
  const [split, setSplit] = useState<Split>(splits[0] ?? 'validation')
  const { task } = runs[0]!
  const hasSameData = new Set(runs.map(({ preparation_id }) => preparation_id ?? '')).size === 1

  const metricRows: Row[] = METRICS[task].map(({ key, name, format, isLowerBetter }) => {
    const values = runs.map(({ metrics }) => metrics?.[split]?.[key])
    const best = bestIndex(values, isLowerBetter)
    const isTie = new Set(values).size === 1
    return {
      name,
      cells: values.map((value) => (value == null ? '—' : format(value))),
      isMarked: (i) => !isTie && best !== null && values[i] === values[best],
    }
  })
  metricRows.push(
    { name: 'Эпох пройдено', cells: runs.map(({ epochs_done }) => epochs_done) },
    { name: 'Время обучения', cells: runs.map(({ seconds }) => formatDuration(seconds)) },
  )

  const settings = settingRows(items)
  const shown = settings.filter(({ cells }) => showsAll || new Set(cells).size > 1)

  const histories = items.map(({ history }) => history)
  const hasValidation = histories.some((items) => items.some((i) => i.validation_loss !== null))
  const where = hasValidation ? 'на валидации' : 'на обучении'
  const chart = (key: HistoryKey) => {
    const { epochs, values } = alignHistories(histories, key)
    const series: Series[] = values.map((line, i) => ({
      ...STYLES[i]!,
      name: runTitle(runs[i]!) + (runs[0]!.model_id === runs[i]!.model_id ? '' : `, ${runs[i]!.model_name}`),
      values: line,
    }))
    return { epochs, series }
  }

  return (
    <div className="mt-8 space-y-12">
      {!hasSameData && (
        <p className="max-w-2xl text-straw">
          Запуски обучены на разных данных, поэтому их метрики сравнивать напрямую нельзя.
        </p>
      )}
      <section>
        <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <h2 className="text-xl font-semibold">Результаты</h2>
          {splits.length > 0 && (
            <div className="flex items-center gap-3">
              <label htmlFor={id} className="text-sm text-ash">
                Данные
              </label>
              <Select
                id={id}
                value={split}
                options={splits.map((name) => [name, SPLIT_NAMES[name]] as const)}
                onChange={setSplit}
              />
            </div>
          )}
        </div>
        <RunTable items={items} rows={metricRows} />
      </section>

      <section className={`grid gap-8 ${task === 'classification' ? 'lg:grid-cols-2' : ''}`}>
        <LineChart
          title={`Ошибка ${where}`}
          {...chart(hasValidation ? 'validation_loss' : 'train_loss')}
          format={formatNumber}
        />
        {task === 'classification' && (
          <LineChart
            title={`Точность ${where}`}
            {...chart(hasValidation ? 'validation_accuracy' : 'train_accuracy')}
            format={formatPercent}
            domain={[0, 1]}
          />
        )}
      </section>

      <section>
        <h2 className="mb-3 text-xl font-semibold">Отличия в настройках</h2>
        <label className="mb-3 flex w-fit items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-straw"
            checked={showsAll}
            onChange={(event) => setShowsAll(event.target.checked)}
          />
          Показать и одинаковые
        </label>
        {shown.length === 0 ? (
          <p className="text-ash">Настройки полностью совпадают.</p>
        ) : (
          <RunTable
            items={items}
            rows={shown.map(({ name, cells }) => {
              const isDifferent = new Set(cells).size > 1
              return { name, cells, isMarked: () => showsAll && isDifferent }
            })}
          />
        )}
      </section>
    </div>
  )
}

export function ComparePage() {
  const { projectId = '' } = useParams()
  const [params] = useSearchParams()
  const ids = params.getAll('run')
  const comparison = useQuery({
    queryKey: ['runs', 'comparison', ids],
    queryFn: () => compareRuns(ids),
    enabled: ids.length > 1,
    refetchInterval: ({ state }) =>
      state.data?.some(({ run }) => isActive(run)) ? 3000 : false,
  })
  return (
    <>
      <Link
        to={`/projects/${projectId}/experiments`}
        className="text-ash underline hover:text-chalk"
      >
        К экспериментам
      </Link>
      <h1 className="mt-3 text-3xl font-bold">Сравнение</h1>
      {ids.length < 2 && <p className="mt-6 text-ash">Выберите хотя бы два запуска.</p>}
      {comparison.isLoading && <p className="mt-6 text-ash">Загружаем запуски…</p>}
      {comparison.isError && (
        <div className="mt-6">
          <ErrorMessage>{describeRunError(comparison.error)}</ErrorMessage>
        </div>
      )}
      {comparison.data && <Comparison key={ids.join()} items={comparison.data} />}
    </>
  )
}
