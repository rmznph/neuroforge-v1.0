import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { BLOCKS } from '../features/model-builder/blocks'
import {
  ENGINE_NAMES,
  isActive,
  LOSS_NAMES,
  OPTIMIZER_NAMES,
  STATUS_NAMES,
} from '../features/training/labels'
import { LineChart, type Series } from '../features/training/LineChart'
import { describeRunError } from '../features/training/RunForm'
import { useTrainingRun } from '../features/training/useTrainingRun'
import { getVersion } from '../services/models'
import { controlRun, createRun, deleteRun } from '../services/training'
import type { Epoch, TrainingRun } from '../types/training'
import {
  formatBytes,
  formatCount,
  formatDuration,
  formatNumber,
  formatPercent,
} from '../utils/format'

const TRAIN = { name: 'обучение', color: 'var(--color-steel)' }
const VALIDATION = { name: 'валидация', color: 'var(--color-bronze)' }
const TABLE_ROWS = 500

export function RunPage() {
  const { runId = '' } = useParams()
  // Another run must not inherit the epochs of this one.
  return <Run key={runId} runId={runId} />
}

function statusText({ status, command }: TrainingRun): string {
  if (status === 'running' && command === 'pause') return 'Ставим на паузу после этой эпохи…'
  if (status === 'running' && command === 'stop') return 'Останавливаем после этой эпохи…'
  return STATUS_NAMES[status]
}

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-x-10 gap-y-1.5 text-sm sm:grid-cols-2">
      {items.map(([name, value]) => (
        <div key={name} className="flex justify-between gap-4 border-b border-seam/40 py-1">
          <dt className="text-ash">{name}</dt>
          <dd className="text-right tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Charts({ epochs, task }: { epochs: Epoch[]; task: TrainingRun['task'] }) {
  const numbers = epochs.map(({ epoch }) => epoch)
  const pair = (
    train: 'train_loss' | 'train_accuracy',
    validation: 'validation_loss' | 'validation_accuracy',
  ): Series[] => {
    const lines = [{ ...TRAIN, values: epochs.map((item) => item[train]) }]
    if (epochs[0]?.[validation] != null) {
      lines.push({ ...VALIDATION, values: epochs.map((item) => item[validation]) })
    }
    return lines
  }
  return (
    <div className={`grid gap-8 ${task === 'classification' ? 'lg:grid-cols-2' : ''}`}>
      <LineChart
        title="Ошибка"
        epochs={numbers}
        series={pair('train_loss', 'validation_loss')}
        format={formatNumber}
      />
      {task === 'classification' && (
        <LineChart
          title="Точность"
          epochs={numbers}
          series={pair('train_accuracy', 'validation_accuracy')}
          format={formatPercent}
          domain={[0, 1]}
        />
      )}
    </div>
  )
}

function EpochTable({ epochs, task }: { epochs: Epoch[]; task: TrainingRun['task'] }) {
  const isClassification = task === 'classification'
  const cell = (value: number | null, format: (value: number) => string) =>
    value === null ? '—' : format(value)
  return (
    <details>
      <summary className="w-fit cursor-pointer text-ash hover:text-chalk">Таблица по эпохам</summary>
      {epochs.length > TABLE_ROWS && (
        <p className="mt-3 text-sm text-ash">Показаны последние {TABLE_ROWS} эпох.</p>
      )}
      <div className="mt-3 max-h-96 overflow-auto">
        <table className="w-full text-right text-sm tabular-nums">
          <thead className="sticky top-0 bg-graphite text-ash">
            <tr>
              <th className="py-2 pr-4 text-left font-medium">Эпоха</th>
              <th className="px-4 font-medium">Ошибка</th>
              <th className="px-4 font-medium">Ошибка на валидации</th>
              {isClassification && <th className="px-4 font-medium">Точность</th>}
              {isClassification && <th className="px-4 font-medium">Точность на валидации</th>}
              <th className="pl-4 font-medium">Время, с</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-seam/40">
            {epochs
              .slice(-TABLE_ROWS)
              .reverse()
              .map((item) => (
                <tr key={item.epoch}>
                  <td className="py-1.5 pr-4 text-left">{item.epoch}</td>
                  <td className="px-4">{formatNumber(item.train_loss)}</td>
                  <td className="px-4">{formatNumber(item.validation_loss)}</td>
                  {isClassification && (
                    <td className="px-4">{cell(item.train_accuracy, formatPercent)}</td>
                  )}
                  {isClassification && (
                    <td className="px-4">{cell(item.validation_accuracy, formatPercent)}</td>
                  )}
                  <td className="pl-4">{formatNumber(item.seconds)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

/** How strongly every layer is changing. Bars are compared with the largest one. */
function Gradients({ run, last }: { run: TrainingRun; last: Epoch }) {
  const version = useQuery({
    queryKey: ['models', run.model_id, 'versions', run.version_number],
    queryFn: () => getVersion(run.model_id, run.version_number),
    staleTime: Infinity,
  })
  const nodes = version.data?.architecture.nodes ?? []
  const items = Object.entries(last.gradient_norms)
    .filter(([name]) => name.endsWith('.weight'))
    .map(([name, value]) => {
      const node = nodes.find(({ id }) => id === name.slice(0, -'.weight'.length))
      const units = node && 'units' in node ? ` ${node.units}` : ''
      return { name, value, title: node ? BLOCKS[node.type].title + units : '…' }
    })
  const largest = Math.max(...items.map(({ value }) => value)) || 1
  return (
    <section>
      <h2 className="mb-1 text-xl font-semibold">Градиенты слоёв</h2>
      <p className="mb-4 max-w-2xl text-sm text-ash">
        Насколько сильно ошибка требует изменить веса слоя. Если у первых слоёв почти ноль, они не
        учатся.
      </p>
      <ul className="max-w-2xl space-y-2 text-sm">
        {items.map(({ name, value, title }) => (
          <li key={name} className="grid grid-cols-[7rem_1fr_5rem] items-center gap-3">
            <span className="truncate">{title}</span>
            <span className="h-2 rounded-r bg-violet" style={{ width: `${(value / largest) * 100}%` }} />
            <span className="text-right tabular-nums">{formatNumber(value)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Run({ runId }: { runId: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { live, problem, setRun } = useTrainingRun(runId)

  const control = useMutation({
    mutationFn: (action: 'pause' | 'resume' | 'stop') => controlRun(runId, action),
    onSuccess: setRun,
  })
  const repeat = useMutation({
    mutationFn: ({ model_id, version_number, engine, device, config }: TrainingRun) =>
      createRun(model_id, { version_number, engine, device, config }),
    onSuccess: (run) => navigate(`/training/${run.id}`),
  })
  const remove = useMutation({
    mutationFn: () => deleteRun(runId),
    onSuccess: async () => {
      if (!live) return
      await queryClient.invalidateQueries({ queryKey: ['runs', live.run.model_id] })
      await navigate(`/models/${live.run.model_id}/training`)
    },
  })

  if (problem === 'not-found') {
    return <ErrorMessage>Такого запуска нет. Возможно, его удалили.</ErrorMessage>
  }
  if (!live) {
    return problem === 'offline' ? (
      <ErrorMessage>Нет связи с сервером. Пробуем подключиться снова.</ErrorMessage>
    ) : (
      <p className="text-ash">Загружаем запуск…</p>
    )
  }

  const { run, epochs } = live
  const { config, status } = run
  const last = epochs.at(-1)
  const error = control.error ?? repeat.error ?? remove.error
  const isBusy = control.isPending || repeat.isPending || remove.isPending
  const progress = Math.min(1, run.epochs_done / config.epochs)
  // The last epochs show the speed better than the average, which includes the slow start.
  const recent = epochs.slice(-20)
  const epochSeconds = recent.reduce((sum, { seconds }) => sum + seconds, 0) / (recent.length || 1)
  const batches = Math.ceil(run.data.rows.train / config.batch_size)
  const stoppedEarly = status === 'completed' && run.epochs_done < config.epochs
  const loss =
    config.loss ??
    (run.task === 'regression' ? 'mse' : null)

  return (
    <div className="space-y-10">
      <div>
        <Link
          to={`/models/${run.model_id}/training`}
          className="text-ash underline hover:text-chalk"
        >
          Ко всем запускам
        </Link>
        <h1 className="mt-3 text-3xl font-bold">Запуск {run.number}</h1>

        <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p
            role="status"
            className={`text-lg font-medium ${status === 'failed' ? 'text-alarm' : ''}`}
          >
            {statusText(run)}
          </p>
          <p className="text-ash tabular-nums">
            Эпоха {run.epochs_done} из {config.epochs}
            {status === 'running' &&
              last &&
              `, осталось ${formatDuration(epochSeconds * (config.epochs - run.epochs_done))}`}
          </p>
        </div>
        <div
          role="progressbar"
          aria-label="Ход обучения"
          aria-valuenow={Math.round(progress * 100)}
          className="mt-2 h-2 overflow-hidden rounded-full bg-plate"
        >
          <div className="h-full bg-straw" style={{ width: `${progress * 100}%` }} />
        </div>
        {run.error && <p className="mt-3 max-w-2xl text-alarm">{run.error}</p>}
        {stoppedEarly && (
          <p className="mt-3 max-w-2xl text-ash">
            Ошибка на валидации не падала {config.early_stopping} эпох, поэтому обучение закончилось
            раньше. Сохранены веса лучшей эпохи.
          </p>
        )}
        {status === 'queued' && (
          <p className="mt-3 text-ash">Обучение начнётся, когда освободится процесс обучения.</p>
        )}
        {problem === 'offline' && (
          <p className="mt-3 text-straw">Связь с сервером прервалась, подключаемся снова.</p>
        )}

        <div className="mt-5 flex flex-wrap gap-3">
          {isActive(run) && (
            <Button
              onClick={() => control.mutate('pause')}
              disabled={isBusy || run.command !== null}
            >
              Пауза
            </Button>
          )}
          {run.can_resume && (
            <Button onClick={() => control.mutate('resume')} disabled={isBusy}>
              Продолжить
            </Button>
          )}
          {(isActive(run) || status === 'paused') && (
            <Button
              variant="secondary"
              onClick={() => control.mutate('stop')}
              disabled={isBusy || run.command === 'stop'}
            >
              Остановить
            </Button>
          )}
          {!isActive(run) && status !== 'paused' && (
            <Button variant="secondary" onClick={() => repeat.mutate(run)} disabled={isBusy}>
              Запустить заново
            </Button>
          )}
          <Button
            variant="danger"
            disabled={isBusy}
            onClick={() => {
              if (window.confirm(`Удалить запуск ${run.number} со всеми результатами?`)) {
                remove.mutate()
              }
            }}
          >
            Удалить
          </Button>
        </div>
        {error && (
          <div className="mt-4">
            <ErrorMessage>{describeRunError(error)}</ErrorMessage>
          </div>
        )}
      </div>

      {last && (
        <>
          <Charts epochs={epochs} task={run.task} />
          <EpochTable epochs={epochs} task={run.task} />
          <Gradients run={run} last={last} />
        </>
      )}

      <section>
        <h2 className="mb-4 text-xl font-semibold">Подробности</h2>
        <Facts
          items={[
            ['Данные', `${run.data.dataset}, столбец «${run.data.target}»`],
            [
              'Строк для обучения и валидации',
              `${formatCount(run.data.rows.train)} и ${formatCount(run.data.rows.validation)}`,
            ],
            [
              'Версия сети',
              <Link key="version" to={`/models/${run.model_id}`} className="underline">
                {run.version_number}
              </Link>,
            ],
            ['Движок', ENGINE_NAMES[run.engine]],
            [
              'Устройство',
              run.environment
                ? run.environment.device.type === 'cuda'
                  ? run.environment.device.name
                  : 'процессор'
                : '—',
            ],
            ...(last?.memory_bytes
              ? [['Память видеокарты', formatBytes(last.memory_bytes)] as [string, string]]
              : []),
            ['Оптимизатор', OPTIMIZER_NAMES[config.optimizer.type]],
            ['Скорость обучения', formatNumber(config.optimizer.learning_rate)],
            ['Размер батча', formatCount(config.batch_size)],
            ...(loss ? [['Функция потерь', LOSS_NAMES[loss]] as [string, string]] : []),
            [
              'Ранняя остановка',
              config.early_stopping === null ? 'нет' : `через ${config.early_stopping} эпох`,
            ],
            ['Seed', String(config.seed)],
            ['Время обучения', last ? formatDuration(run.seconds) : '—'],
            ['Батчей в секунду', last ? formatNumber(Math.round(batches / epochSeconds)) : '—'],
          ]}
        />
      </section>
    </div>
  )
}
