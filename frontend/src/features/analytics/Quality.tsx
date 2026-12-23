import { useQuery } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { CurveChart } from '../../components/charts/CurveChart'
import { Histogram } from '../../components/charts/Histogram'
import { ScatterChart } from '../../components/charts/ScatterChart'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Select } from '../../components/ui/Select'
import { describeError } from '../../services/api'
import { getReport } from '../../services/training'
import type {
  ClassificationReport,
  RegressionReport,
  Split,
  TrainingRun,
} from '../../types/training'
import { formatCount, formatPercent, formatRows } from '../../utils/format'
import { METRICS, SPLIT_NAMES } from '../training/labels'

const SPLITS = ['train', 'validation', 'test'] as const

type MetricTableProps = {
  task: TrainingRun['task']
  metrics: NonNullable<TrainingRun['metrics']>
}

export function MetricTable({ task, metrics }: MetricTableProps) {
  const splits = SPLITS.filter((split) => metrics[split])
  return (
    <div className="overflow-x-auto">
      <table className="w-full max-w-3xl text-sm">
        <thead className="text-ash">
          <tr>
            <th className="py-2 pr-4 text-left font-medium">Метрика</th>
            {splits.map((split) => (
              <th key={split} className="px-2 sm:px-3 text-right font-medium">
                {SPLIT_NAMES[split]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-seam/40">
          {METRICS[task].map(({ key, name, hint, format }) => (
            <tr key={key}>
              <th scope="row" className="py-2 pr-4 text-left font-normal">
                {name}
                <span className="ml-2 hidden text-ash sm:inline">{hint}</span>
              </th>
              {splits.map((split) => {
                const value = metrics[split]?.[key]
                return (
                  <td key={split} className="px-2 sm:px-3 text-right tabular-nums">
                    {value == null ? '—' : format(value)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ConfusionMatrix({ matrix, names }: { matrix: number[][]; names: string[] }) {
  const [active, setActive] = useState<[row: number, column: number] | null>(null)
  const total = (row: number) => matrix[row]!.reduce((a, b) => a + b, 0)
  const describe = ([row, column]: [number, number]) => {
    const count = matrix[row]![column]!
    const share = formatPercent(count / (total(row) || 1))
    return `На самом деле ${names[row]}, сеть ответила ${names[column]}: ${formatRows(count)}, ${share} этого класса`
  }
  return (
    <figure className="min-w-0" onPointerLeave={() => setActive(null)}>
      <figcaption className="mb-2">
        <span className="font-semibold">Матрица ошибок</span>
        <span className="block min-h-10 text-sm text-ash">
          {active
            ? describe(active)
            : 'В строках правильный класс, в столбцах ответ сети. На диагонали верные ответы.'}
        </span>
      </figcaption>
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-0.5 text-sm">
          <thead>
            <tr>
              <td />
              {names.map((name, i) => (
                <th
                  key={i}
                  scope="col"
                  title={name}
                  className="max-w-24 truncate px-1 pb-1 font-normal text-ash"
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.map((counts, row) => (
              <tr key={row}>
                <th
                  scope="row"
                  title={names[row]}
                  className="max-w-32 truncate pr-2 text-right font-normal text-ash"
                >
                  {names[row]}
                </th>
                {counts.map((count, column) => (
                  <td
                    key={column}
                    onPointerEnter={() => setActive([row, column])}
                    onPointerDown={() => setActive([row, column])}
                    className="h-12 min-w-14 rounded-sm text-center tabular-nums"
                    style={{
                      // At most 60%, so the light text stays readable.
                      backgroundColor: `color-mix(in oklab, var(--color-steel) ${Math.round((count / (total(row) || 1)) * 60)}%, var(--color-plate))`,
                    }}
                  >
                    {formatCount(count)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}

function ClassTable({ report, names }: { report: ClassificationReport; names: string[] }) {
  return (
    <div className="max-h-96 min-w-0 overflow-auto">
      <table className="w-full text-right text-sm tabular-nums">
        <caption className="mb-2 text-left text-base font-semibold">По классам</caption>
        <thead className="sticky top-0 bg-graphite text-ash">
          <tr>
            <th className="py-2 pr-4 text-left font-medium">Класс</th>
            <th className="px-2 sm:px-3 font-medium">Precision</th>
            <th className="px-2 sm:px-3 font-medium">Recall</th>
            <th className="px-2 sm:px-3 font-medium">F1</th>
            <th className="pl-2 sm:pl-3 font-medium">Строк</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-seam/40">
          {report.classes.map(({ precision, recall, f1, rows }, i) => (
            <tr key={i}>
              <th scope="row" className="max-w-40 truncate py-2 pr-4 text-left font-normal">
                {names[i]}
              </th>
              <td className="px-2 sm:px-3">{formatPercent(precision)}</td>
              <td className="px-2 sm:px-3">{formatPercent(recall)}</td>
              <td className="px-2 sm:px-3">{formatPercent(f1)}</td>
              <td className="pl-3">{formatCount(rows)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Curves({ report, names }: { report: ClassificationReport; names: string[] }) {
  const id = useId()
  const options = report.classes.flatMap(({ roc }, i) =>
    roc ? [[String(i), names[i]!] as const] : [],
  )
  // With two classes the second one is usually the event of interest: 1, "yes", "true".
  const [chosen, setChosen] = useState(names.length === 2 ? '1' : (options[0]?.[0] ?? '0'))
  const current = report.classes[Number(chosen)]
  const { roc, pr, rows } = current?.roc ? current : (report.classes[Number(options[0]?.[0])] ?? {})
  if (!roc || !pr || !rows) return null
  const share = rows / report.rows
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label htmlFor={id}>Как сеть находит класс</label>
        <Select id={id} value={chosen} options={options} onChange={setChosen} />
      </div>
      <div className="grid gap-8 lg:grid-cols-2">
        <CurveChart
          title="ROC-кривая"
          points={roc}
          xName="Ложные срабатывания"
          yName="Найденные строки класса"
          baseline={[
            [0, 0],
            [1, 1],
          ]}
          hint="Чем ближе линия к левому верхнему углу, тем лучше. Пунктир — случайные ответы."
        />
        <CurveChart
          title="Precision-Recall"
          points={pr}
          xName="Recall"
          yName="Precision"
          baseline={[
            [0, share],
            [1, share],
          ]}
          hint="Чем ближе линия к правому верхнему углу, тем лучше. Пунктир — случайные ответы."
        />
      </div>
    </div>
  )
}

function Regression({ report }: { report: RegressionReport }) {
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <ScatterChart title="Ответы сети и правильные значения" points={report.points} />
      <div>
        <h3 className="font-semibold">Распределение ошибок</h3>
        <p className="mb-2 min-h-10 text-sm text-ash">
          Ответ сети минус правильное значение. Хорошо, когда большинство около нуля.
        </p>
        <Histogram label="Распределение ошибок" {...report.errors} />
      </div>
    </div>
  )
}

/** How good the saved weights are. Shown when training is not going on. */
export function Quality({ run }: { run: TrainingRun }) {
  const id = useId()
  const metrics = run.metrics!
  const splits = SPLITS.filter((split) => metrics[split])
  const [chosen, setChosen] = useState<Split>(splits.at(-1) ?? 'train')
  const report = useQuery({
    // Continued training gives a new report.
    queryKey: ['reports', run.id, run.epochs_done],
    queryFn: () => getReport(run.id),
    staleTime: Infinity,
  })
  const split = report.data?.splits[chosen]
  const names =
    split && 'classes' in split
      ? split.classes.map((_, i) => report.data?.classes?.[i] ?? String(i))
      : []

  return (
    <section>
      <h2 className="mb-1 text-xl font-semibold">Качество сети</h2>
      <p className="mb-4 max-w-2xl text-sm text-ash">
        Самые честные числа — на тесте: эти строки сеть при обучении не видела.
        {run.config.early_stopping !== null && ' Проверены веса лучшей эпохи.'}
      </p>
      <MetricTable task={run.task} metrics={metrics} />

      {report.isError && (
        <div className="mt-6">
          <ErrorMessage>{describeError(report.error)}</ErrorMessage>
        </div>
      )}
      {split && (
        <div className="mt-10 space-y-10">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor={id}>Показать на данных</label>
            <Select
              id={id}
              value={chosen}
              options={splits.map((name) => [name, SPLIT_NAMES[name]] as const)}
              onChange={setChosen}
            />
            <span className="text-sm text-ash">{formatRows(split.rows)}</span>
          </div>
          {'classes' in split ? (
            <>
              <div className="grid gap-8 lg:grid-cols-2">
                {split.matrix && <ConfusionMatrix matrix={split.matrix} names={names} />}
                <ClassTable report={split} names={names} />
              </div>
              <Curves key={chosen} report={split} names={names} />
            </>
          ) : (
            <Regression report={split} />
          )}
        </div>
      )}
    </section>
  )
}
