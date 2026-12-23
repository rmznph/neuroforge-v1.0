import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { NumberField, type Setting } from '../../components/ui/NumberField'
import { Select } from '../../components/ui/Select'
import { ApiError, describeError } from '../../services/api'
import { createRun } from '../../services/training'
import type { Optimizer, RunSettings, TrainingRun } from '../../types/training'
import { ENGINE_NAMES, LOSS_NAMES, OPTIMIZER_NAMES } from './labels'

const OPTIMIZERS: Record<Optimizer['type'], Optimizer> = {
  adam: {
    type: 'adam',
    learning_rate: 0.001,
    weight_decay: 0,
    beta1: 0.9,
    beta2: 0.999,
    epsilon: 1e-8,
  },
  momentum: { type: 'momentum', learning_rate: 0.01, weight_decay: 0, momentum: 0.9 },
  sgd: { type: 'sgd', learning_rate: 0.01, weight_decay: 0 },
}

const EXTRA: Record<Optimizer['type'], Setting[]> = {
  adam: [
    { key: 'beta1', label: 'Beta 1', min: 0, max: 0.9999 },
    { key: 'beta2', label: 'Beta 2', min: 0, max: 0.999999 },
    { key: 'epsilon', label: 'Epsilon', min: 1e-12, max: 0.1 },
  ],
  momentum: [{ key: 'momentum', label: 'Импульс', min: 0.001, max: 0.9999 }],
  sgd: [],
}

const EPOCHS: Setting = {
  key: 'epochs',
  label: 'Эпохи',
  hint: 'Сколько раз сеть увидит все данные',
  min: 1,
  max: 10_000,
  integer: true,
}
const BATCH: Setting = {
  key: 'batch_size',
  label: 'Размер батча',
  hint: 'Строк на один шаг обучения',
  min: 1,
  max: 100_000,
  integer: true,
}
const RATE: Setting = {
  key: 'learning_rate',
  label: 'Скорость обучения',
  hint: 'Если ошибка скачет или растёт, уменьшите',
  min: 1e-8,
  max: 10,
}
const DECAY: Setting = {
  key: 'weight_decay',
  label: 'Weight decay',
  hint: 'Штраф за большие веса',
  min: 0,
  max: 1,
}
const SEED: Setting = {
  key: 'seed',
  label: 'Seed',
  hint: 'С тем же числом результат повторится',
  min: 0,
  max: 2 ** 32 - 1,
  integer: true,
}
const PATIENCE: Setting = {
  key: 'early_stopping',
  label: 'Ждать улучшения, эпох',
  min: 1,
  max: 10_000,
  integer: true,
}

const DEFAULTS: Omit<RunSettings, 'version_number'> = {
  engine: 'numpy',
  device: 'auto',
  config: {
    epochs: 50,
    batch_size: 32,
    optimizer: OPTIMIZERS.adam,
    loss: null,
    seed: 42,
    early_stopping: null,
  },
}

function Labelled({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="[&_select]:h-[42px] [&_select]:w-full">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1.5 text-sm text-ash">{hint}</p>}
    </div>
  )
}

export function describeRunError(error: unknown): string {
  // The server explains why it refuses to start or to change a run.
  if (error instanceof ApiError && error.status === 409 && error.detail) return error.detail
  return describeError(error)
}

type Props = {
  modelId: string
  task: TrainingRun['task']
  versions: readonly (readonly [string, string])[]
  /** Settings of the last run, to start from them. */
  previous: TrainingRun | undefined
}

export function RunForm({ modelId, task, versions, previous }: Props) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [version, setVersion] = useState(versions[0]?.[0] ?? '1')
  const [engine, setEngine] = useState(previous?.engine ?? DEFAULTS.engine)
  const [device, setDevice] = useState(
    previous?.engine === 'pytorch' ? previous.device : DEFAULTS.device,
  )
  const [config, setConfig] = useState(() => ({
    ...(previous?.config ?? DEFAULTS.config),
    // The previous run may have been for another task.
    loss: previous?.task === task ? previous.config.loss : null,
  }))
  const { optimizer } = config

  const create = useMutation({
    mutationFn: () =>
      createRun(modelId, { version_number: Number(version), engine, device, config }),
    onSuccess: async (run) => {
      void queryClient.invalidateQueries({ queryKey: ['runs', modelId] })
      await navigate(`/training/${run.id}`)
    },
  })

  const number = (setting: Setting) => (
    <NumberField
      key={setting.key}
      setting={setting}
      value={config[setting.key as 'epochs']}
      onChange={(value) => setConfig((current) => ({ ...current, [setting.key]: value }))}
    />
  )
  const optimizerNumber = (setting: Setting) => (
    <NumberField
      key={`${optimizer.type}.${setting.key}`}
      setting={setting}
      value={(optimizer as unknown as Record<string, number>)[setting.key] ?? 0}
      onChange={(value) =>
        setConfig((current) => ({
          ...current,
          optimizer: { ...current.optimizer, [setting.key]: value } as Optimizer,
        }))
      }
    />
  )

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault()
        // Fields keep wrong text to themselves, so the form looks for it.
        const wrong = event.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')
        if (wrong) {
          wrong.closest('details')?.setAttribute('open', '')
          wrong.focus()
          return
        }
        create.mutate()
      }}
    >
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        <Labelled
          label="Движок"
          hint={
            engine === 'numpy'
              ? 'Написан с нуля. Быстрее на маленьких сетях.'
              : 'Быстрее на больших сетях, умеет работать на видеокарте.'
          }
        >
          {(id) => (
            <Select
              id={id}
              value={engine}
              options={[
                ['numpy', ENGINE_NAMES.numpy],
                ['pytorch', ENGINE_NAMES.pytorch],
              ]}
              onChange={setEngine}
            />
          )}
        </Labelled>
        {engine === 'pytorch' && (
          <Labelled label="Устройство" hint="Без видеокарты NVIDIA считает процессор.">
            {(id) => (
              <Select
                id={id}
                value={device}
                options={[
                  ['auto', 'Выбрать автоматически'],
                  ['cpu', 'Процессор'],
                  ['cuda', 'Видеокарта'],
                ]}
                onChange={setDevice}
              />
            )}
          </Labelled>
        )}
        <Labelled label="Версия сети">
          {(id) => (
            <Select<string> id={id} value={version} options={versions} onChange={setVersion} />
          )}
        </Labelled>
        {number(EPOCHS)}
        {number(BATCH)}
        <Labelled label="Оптимизатор">
          {(id) => (
            <Select
              id={id}
              value={optimizer.type}
              options={[
                ['adam', OPTIMIZER_NAMES.adam],
                ['momentum', OPTIMIZER_NAMES.momentum],
                ['sgd', OPTIMIZER_NAMES.sgd],
              ]}
              onChange={(type) => setConfig({ ...config, optimizer: OPTIMIZERS[type] })}
            />
          )}
        </Labelled>
        {optimizerNumber(RATE)}
      </div>

      <div className="space-y-4">
        <label className="flex items-center gap-2.5">
          <input
            type="checkbox"
            className="size-4 accent-straw"
            checked={config.early_stopping !== null}
            onChange={(event) =>
              setConfig({ ...config, early_stopping: event.target.checked ? 10 : null })
            }
          />
          Остановиться раньше, если ошибка на валидации перестала падать
        </label>
        {config.early_stopping !== null && <div className="max-w-60">{number(PATIENCE)}</div>}
      </div>

      <details>
        <summary className="w-fit cursor-pointer text-ash hover:text-chalk">
          Дополнительные настройки
        </summary>
        <div className="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          {optimizerNumber(DECAY)}
          {EXTRA[optimizer.type].map(optimizerNumber)}
          {number(SEED)}
          {task === 'regression' && (
            <Labelled label="Функция потерь">
              {(id) => (
                <Select
                  id={id}
                  value={config.loss === 'mae' ? 'mae' : 'mse'}
                  options={[
                    ['mse', LOSS_NAMES.mse],
                    ['mae', LOSS_NAMES.mae],
                  ]}
                  onChange={(loss) => setConfig({ ...config, loss })}
                />
              )}
            </Labelled>
          )}
        </div>
      </details>

      {create.isError && <ErrorMessage>{describeRunError(create.error)}</ErrorMessage>}
      <Button type="submit" disabled={create.isPending}>
        Начать обучение
      </Button>
    </form>
  )
}
