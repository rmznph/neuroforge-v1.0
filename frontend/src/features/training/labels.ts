import type { Architecture } from '../../types/model'
import type { Optimizer, Split, TrainingRun } from '../../types/training'
import { formatCount, formatNumber, formatPercent } from '../../utils/format'
import { BLOCKS } from '../model-builder/blocks'

export const STATUS_NAMES: Record<TrainingRun['status'], string> = {
  queued: 'В очереди',
  running: 'Идёт обучение',
  paused: 'На паузе',
  completed: 'Завершено',
  stopped: 'Остановлено',
  failed: 'Прервано',
}

export const ENGINE_NAMES: Record<TrainingRun['engine'], string> = {
  numpy: 'NumPy Core',
  pytorch: 'PyTorch',
}

export const OPTIMIZER_NAMES: Record<Optimizer['type'], string> = {
  adam: 'Adam',
  momentum: 'SGD с импульсом',
  sgd: 'SGD',
}

export const LOSS_NAMES = {
  cross_entropy: 'Cross Entropy',
  bce_with_logits: 'Binary Cross Entropy',
  mse: 'MSE, средний квадрат ошибки',
  mae: 'MAE, средняя ошибка',
}

export const isActive = ({ status }: TrainingRun) => status === 'queued' || status === 'running'

export const runTitle = ({ name, number }: TrainingRun) => name || `Запуск ${number}`

export const SPLIT_NAMES: Record<Split, string> = {
  train: 'Обучение',
  validation: 'Валидация',
  test: 'Тест',
}

type Metric = {
  key: string
  name: string
  hint: string
  format: (value: number) => string
  isLowerBetter?: boolean
}

export const METRICS: Record<TrainingRun['task'], Metric[]> = {
  classification: [
    { key: 'accuracy', name: 'Точность', hint: 'доля верных ответов', format: formatPercent },
    {
      key: 'f1',
      name: 'F1',
      hint: 'общая оценка по Precision и Recall',
      format: formatPercent,
    },
    {
      key: 'precision',
      name: 'Precision',
      hint: 'как часто сеть права, когда называет класс',
      format: formatPercent,
    },
    {
      key: 'recall',
      name: 'Recall',
      hint: 'какую часть строк класса сеть находит',
      format: formatPercent,
    },
    {
      key: 'roc_auc',
      name: 'ROC-AUC',
      hint: 'насколько хорошо сеть отделяет классы, 50 % у случайных ответов',
      format: formatPercent,
    },
    {
      key: 'pr_auc',
      name: 'PR-AUC',
      hint: 'то же, но строже к редким классам',
      format: formatPercent,
    },
    {
      key: 'loss',
      name: 'Ошибка',
      hint: 'то, что сеть уменьшает при обучении',
      format: formatNumber,
      isLowerBetter: true,
    },
  ],
  regression: [
    {
      key: 'rmse',
      name: 'RMSE',
      hint: 'типичная ошибка, большие промахи весят больше',
      format: formatNumber,
      isLowerBetter: true,
    },
    {
      key: 'mae',
      name: 'MAE',
      hint: 'на сколько сеть ошибается в среднем',
      format: formatNumber,
      isLowerBetter: true,
    },
    {
      key: 'mse',
      name: 'MSE',
      hint: 'средний квадрат ошибки',
      format: formatNumber,
      isLowerBetter: true,
    },
    {
      key: 'r2',
      name: 'R²',
      hint: '100 % у точных ответов, 0 % у ответа «всегда среднее»',
      format: formatPercent,
    },
  ],
}

/** Index of the best value, or null if no value is known. The first of equal ones wins. */
export function bestIndex(values: (number | null | undefined)[], isLowerBetter = false) {
  let best: number | null = null
  values.forEach((value, i) => {
    if (value == null) return
    const record = best === null ? null : values[best]!
    if (record === null || (isLowerBetter ? value < record : value > record)) best = i
  })
  return best as number | null
}

/** Settings of a run by name, the same on the page of the run and in comparisons. */
type Settings = Pick<
  TrainingRun,
  'data' | 'version_number' | 'engine' | 'config' | 'environment' | 'task'
>

export function describeSettings({ data, version_number, engine, config, ...run }: Settings) {
  const { optimizer, early_stopping } = config
  const device = run.environment?.device
  const loss = config.loss ?? (run.task === 'regression' ? 'mse' : null)
  const settings: [string, string][] = [
    ['Данные', `${data.dataset}, столбец «${data.target}»`],
    ['Строк для обучения', formatCount(data.rows.train)],
    ['Строк для валидации', formatCount(data.rows.validation)],
    ['Версия сети', String(version_number)],
    ['Движок', ENGINE_NAMES[engine]],
    ['Устройство', !device ? '—' : device.type === 'cuda' ? device.name : 'процессор'],
    ['Эпох, не больше', formatCount(config.epochs)],
    ['Размер батча', formatCount(config.batch_size)],
    ['Оптимизатор', OPTIMIZER_NAMES[optimizer.type]],
    ['Скорость обучения', formatNumber(optimizer.learning_rate)],
    ['Weight decay', formatNumber(optimizer.weight_decay)],
  ]
  if (optimizer.type === 'momentum') settings.push(['Импульс', formatNumber(optimizer.momentum)])
  if (optimizer.type === 'adam') {
    settings.push(['Beta 1', formatNumber(optimizer.beta1)])
    settings.push(['Beta 2', formatNumber(optimizer.beta2)])
    settings.push(['Epsilon', formatNumber(optimizer.epsilon)])
  }
  if (loss) settings.push(['Функция потерь', LOSS_NAMES[loss]])
  settings.push(['Ранняя остановка', early_stopping === null ? 'нет' : `${early_stopping} эпох`])
  settings.push(['Seed', String(config.seed)])
  if (run.environment) {
    const { python, numpy } = run.environment
    settings.push(['Python и NumPy', `${python} и ${numpy}`])
    if (device?.torch_version) settings.push(['Версия PyTorch', device.torch_version])
  }
  return settings
}

/** Blocks of a network in the order the data goes through them. */
export function describeNetwork({ nodes, edges }: Architecture): string[] {
  const names = []
  let node = nodes.find(({ type }) => type === 'input')
  while (node && names.length < nodes.length) {
    const { title } = BLOCKS[node.type]
    if ('features' in node) names.push(`${title} ${node.features}`)
    else if ('units' in node) names.push(`${title} ${node.units}`)
    else if ('rate' in node) names.push(`${title} ${formatPercent(node.rate)}`)
    else names.push(title)
    const { id } = node
    const next = edges.find(({ source }) => source === id)?.target
    node = nodes.find((item) => item.id === next)
  }
  return names
}
