import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Lightbulb, Save, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { LineChart, type Series } from '../components/charts/LineChart'
import { Button } from '../components/ui/Button'
import { confirm } from '../components/ui/Confirm'
import { Dialog } from '../components/ui/Dialog'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Facts } from '../components/ui/Facts'
import { Tabs, useTab } from '../components/ui/Tabs'
import { diagnose } from '../features/analytics/diagnose'
import { Quality } from '../features/analytics/Quality'
import { RunNotes } from '../features/experiments/RunNotes'
import { BLOCKS } from '../features/model-builder/blocks'
import { toColumns } from '../features/network/columns'
import { SaveModel } from '../features/registry/SaveModel'
import { describeSettings, isActive, runTitle } from '../features/training/labels'
import { RunStage, TRAIN, useRunVersion, VALIDATION } from '../features/training/RunStage'
import { useTrainingRun } from '../features/training/useTrainingRun'
import { describeRefusal } from '../services/api'
import { controlRun, deleteRun, restartRun } from '../services/training'
import { useSetPlace } from '../stores/place'
import type { Epoch, TrainingRun } from '../types/training'
import {
  formatBytes,
  formatDuration,
  formatNumber,
  formatPercent,
} from '../utils/format'

const TABLE_ROWS = 500

export function RunPage() {
  const { runId = '' } = useParams()
  // Another run must not inherit the epochs of this one.
  return <Run key={runId} runId={runId} />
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
          <thead className="sticky top-0 bg-ground text-ash">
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
  const version = useRunVersion(run)
  if (!version.data) return null
  // The same names and the same order as on the picture of the network.
  const items = toColumns(version.data.architecture)
    .columns.flatMap(({ id, title, chips }) => [
      { id, title },
      ...chips.map((chip) => ({ id: chip.id, title: BLOCKS[chip.block.type].title })),
    ])
    .flatMap(({ id, title }) => {
      const value = last.gradient_norms[`${id}.weight`]
      return value === undefined ? [] : [{ id, title, value }]
    })
  const largest = Math.max(...items.map(({ value }) => value)) || 1
  return (
    <section>
      <h2 className="mb-1 text-lg font-semibold">Градиенты слоёв</h2>
      <p className="mb-4 max-w-2xl text-sm text-ash">
        Насколько сильно ошибка требует изменить веса слоя. Если у первых слоёв почти ноль, они не
        учатся.
      </p>
      <ul className="max-w-2xl space-y-2 text-sm">
        {items.map(({ id, value, title }) => (
          <li key={id} className="grid grid-cols-[7rem_1fr_5rem] items-center gap-3">
            <span className="truncate">{title}</span>
            <span className="h-2 rounded-r bg-violet" style={{ width: `${(value / largest) * 100}%` }} />
            <span className="text-right tabular-nums">{formatNumber(value)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const TABS = [
  ['progress', 'Ход обучения'],
  ['quality', 'Качество'],
  ['settings', 'Настройки'],
  ['notes', 'Заметки'],
] as const

function Run({ runId }: { runId: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { live, problem, setRun } = useTrainingRun(runId)
  const [isSaving, setIsSaving] = useState(false)
  const tab = useTab(TABS)
  const place = live?.run
  useSetPlace(
    place
      ? {
          projectId: place.project_id,
          section: 'models',
          crumbs: [
            { label: place.model_name, to: `/models/${place.model_id}` },
            { label: 'Обучение', to: `/models/${place.model_id}/training` },
            { label: runTitle(place) },
          ],
        }
      : null,
  )

  const control = useMutation({
    mutationFn: (action: 'pause' | 'resume' | 'stop') => controlRun(runId, action),
    onSuccess: setRun,
  })
  const repeat = useMutation({
    mutationFn: () => restartRun(runId),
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

  if (problem === 'not-found' || (!live && problem === 'offline')) {
    return (
      <div className="p-4 lg:p-8">
        <ErrorMessage>
          {problem === 'offline'
            ? 'Нет связи с сервером. Пробуем подключиться снова.'
            : 'Такого запуска нет. Возможно, его удалили.'}
        </ErrorMessage>
      </div>
    )
  }
  if (!live) {
    return (
      <div role="status" aria-label="Загружаем запуск" className="space-y-4 p-4 lg:p-6">
        <div className="skeleton h-9 w-64" />
        <div className="skeleton h-[60dvh]" />
      </div>
    )
  }

  const { run, epochs } = live
  const { config, status } = run
  const last = epochs.at(-1)
  const error = control.error ?? repeat.error ?? remove.error
  const isBusy = control.isPending || repeat.isPending || remove.isPending
  const seconds = epochs.slice(-20).map((item) => item.seconds)
  const epochSeconds = seconds.reduce((sum, value) => sum + value, 0) / (seconds.length || 1)
  const batches = Math.ceil(run.data.rows.train / config.batch_size)
  const stoppedEarly = status === 'completed' && run.epochs_done < config.epochs
  const advice = diagnose(run, epochs)
  const isFinished = status === 'completed' || status === 'stopped'
  const canSave = isFinished && run.metrics !== null && run.preparation_id !== null

  const askToRemove = async () => {
    const isAgreed = await confirm({
      title: `Удалить «${runTitle(run)}»?`,
      text: 'Пропадут график, метрики и обученные веса. Сохранённые модели останутся.',
      action: 'Удалить запуск',
    })
    if (isAgreed) remove.mutate()
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 lg:px-6">
        <div className="mr-auto min-w-0">
          <h1 className="text-xl font-bold wrap-anywhere">{runTitle(run)}</h1>
          <p className="text-sm text-ash wrap-anywhere">
            Модель «{run.model_name}», версия {run.version_number}
          </p>
        </div>
        <Button
          variant="quiet"
          size="icon"
          aria-label="Удалить запуск"
          title="Удалить запуск"
          disabled={isBusy}
          onClick={() => void askToRemove()}
        >
          <Trash2 size={18} aria-hidden />
        </Button>
        {canSave && (
          <Button onClick={() => setIsSaving(true)}>
            <Save size={18} aria-hidden /> Сохранить модель
          </Button>
        )}
      </div>
      {(error || run.error || problem === 'offline' || status === 'queued' || stoppedEarly) && (
        <div className="space-y-2 px-4 pb-4 lg:px-6">
          {error && <ErrorMessage>{describeRefusal(error)}</ErrorMessage>}
          {run.error && <ErrorMessage>{run.error}</ErrorMessage>}
          {problem === 'offline' && (
            <p className="text-amber">Связь с сервером прервалась, подключаемся снова.</p>
          )}
          {status === 'queued' && (
            <p className="text-ash">Обучение начнётся, когда освободится процесс обучения.</p>
          )}
          {stoppedEarly && (
            <p className="max-w-3xl text-ash">
              Ошибка на валидации не падала {config.early_stopping} эпох, поэтому обучение
              закончилось раньше. Сохранены веса лучшей эпохи.
            </p>
          )}
        </div>
      )}
      {canSave && isSaving && (
        <Dialog
          label="Сохранение модели"
          onClose={() => setIsSaving(false)}
          className="pop m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl p-6"
        >
          <SaveModel run={run} onCancel={() => setIsSaving(false)} />
        </Dialog>
      )}

      <RunStage
        live={live}
        isBusy={isBusy}
        onControl={(action) => control.mutate(action)}
        onRestart={() => repeat.mutate()}
      />

      <div className="mx-auto max-w-5xl px-4 pt-6 pb-16 lg:px-8">
        <div data-tour="tabs">
          <Tabs label="Разделы запуска" tabs={TABS} />
        </div>
        {tab === 'progress' &&
          (last ? (
            <div className="space-y-12">
              {advice.length > 0 && (
                <section>
                  <h2 className="mb-4 text-lg font-semibold">Что можно улучшить</h2>
                  <ul className="grid gap-x-10 gap-y-5 md:grid-cols-2">
                    {advice.map(({ title, text }) => (
                      <li key={title} className="flex gap-3">
                        <Lightbulb size={19} aria-hidden className="mt-0.5 shrink-0 text-amber" />
                        <span>
                          <h3 className="font-medium">{title}</h3>
                          <p className="mt-1 text-ash">{text}</p>
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <Charts epochs={epochs} task={run.task} />
              <Gradients run={run} last={last} />
              <EpochTable epochs={epochs} task={run.task} />
            </div>
          ) : (
            <p className="text-ash">Графики появятся после первой эпохи.</p>
          ))}
        {tab === 'quality' &&
          (run.metrics && !isActive(run) ? (
            <Quality run={run} />
          ) : (
            <p className="max-w-prose text-ash">
              Когда обучение закончится, здесь будет видно, как сеть отвечает на строках, которых
              она не видела, и где ошибается.
            </p>
          ))}
        {tab === 'settings' && (
          <Facts
            items={[
              ...describeSettings(run),
              ...(last?.memory_bytes
                ? [['Память видеокарты', formatBytes(last.memory_bytes)] as [string, string]]
                : []),
              ['Время обучения', last ? formatDuration(run.seconds) : '—'],
              ['Батчей в секунду', last ? formatNumber(Math.round(batches / epochSeconds)) : '—'],
            ]}
          />
        )}
        {tab === 'notes' && <RunNotes run={run} onSaved={setRun} />}
      </div>
    </>
  )
}
