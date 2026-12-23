/** The way from a table to answers, and how far the project has gone. */
import type { Dataset } from '../../types/dataset'
import type { Model, PreparedData } from '../../types/model'
import type { SavedModelSummary } from '../../types/registry'
import type { TrainingRun } from '../../types/training'
import { formatPlural } from '../../utils/format'
import { isActive } from '../training/labels'

/** Everything except the saved models comes with the latest first. */
export type ProjectState = {
  datasets: Dataset[]
  prepared: PreparedData[]
  models: Model[]
  runs: TrainingRun[]
  saved: SavedModelSummary[]
}

type StepId = 'data' | 'preparation' | 'model' | 'training' | 'answers'
export type Step = { id: StepId; name: string; note: string; to: string; isDone: boolean }
type Advice = { title: string; text: string; action: string; to: string }

export function projectPath(projectId: string, state: ProjectState) {
  const { datasets, prepared, models, runs, saved } = state
  const home = `/projects/${projectId}`
  const [dataset] = datasets
  const [model] = models
  const answer = [...saved].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const active = runs.find(isActive)
  const finished = runs.find(({ status }) => status === 'completed' || status === 'stopped')

  const preparation = dataset ? `/datasets/${dataset.id}?tab=preparation` : `${home}/data`
  const training = model ? `/models/${model.id}/training` : `${home}/models`

  const steps: Step[] = [
    {
      id: 'data',
      name: 'Данные',
      note: dataset ? dataset.name : 'Нужна таблица',
      to: `${home}/data`,
      isDone: datasets.length > 0,
    },
    {
      id: 'preparation',
      name: 'Подготовка',
      note: prepared[0] ? `Ответ: ${prepared[0].target}` : 'Выбрать, что угадывать',
      to: preparation,
      isDone: prepared.length > 0,
    },
    {
      id: 'model',
      name: 'Сеть',
      note: model ? model.name : 'Собрать слои',
      to: models.length === 1 ? `/models/${model!.id}` : `${home}/models`,
      isDone: models.length > 0,
    },
    {
      id: 'training',
      name: 'Обучение',
      note: active
        ? 'Идёт сейчас'
        : runs.length > 0
          ? formatPlural(runs.length, 'запуск', 'запуска', 'запусков')
          : 'Подобрать веса',
      to: active ? `/training/${active.id}` : training,
      isDone: finished !== undefined,
    },
    {
      id: 'answers',
      name: 'Ответы',
      note: answer ? answer.name : 'Задать вопрос сети',
      to: answer
        ? `/saved/${answer.id}`
        : finished
          ? `/training/${finished.id}`
          : `${home}/saved`,
      isDone: saved.length > 0,
    },
  ]

  const next = steps.find(({ isDone }) => !isDone)?.id
  const advice: Record<StepId, Advice> = {
    data: {
      title: 'Загрузите данные',
      text: 'Сеть учится на примерах. Подойдёт таблица, где каждая строка — один пример, а один из столбцов — правильный ответ.',
      action: 'Загрузить данные',
      to: `${home}/data`,
    },
    preparation: {
      title: 'Подготовьте данные',
      text: 'Выберите столбец, который сеть будет угадывать, и уберите лишние. Остальное уже подобрано.',
      action: 'Перейти к подготовке',
      to: preparation,
    },
    model: {
      title: 'Соберите сеть',
      text: 'Начните с готовой небольшой сети под ваши данные. Слои и нейроны можно поменять в любой момент.',
      action: 'Создать модель',
      to: `${home}/models?new`,
    },
    training: {
      title: 'Обучите сеть',
      text: 'Настройки по умолчанию подходят для первого раза. На небольшой таблице это займёт секунды.',
      action: 'Перейти к обучению',
      to: training,
    },
    answers: {
      title: 'Сохраните обученную модель',
      text: 'Обучение закончено. Откройте результат и сохраните модель, чтобы задавать ей вопросы.',
      action: 'Открыть результат',
      to: finished ? `/training/${finished.id}` : `${home}/saved`,
    },
  }
  const done: Advice = {
    title: 'Сеть готова отвечать',
    text: 'Меняйте входные значения и смотрите, что она ответит. Хотите точнее? Попробуйте другую сеть или настройки и сравните запуски в «Экспериментах».',
    action: 'Задать вопрос',
    to: `/saved/${answer?.id ?? ''}`,
  }
  const watching: Advice = {
    title: 'Сеть сейчас учится',
    text: 'Посмотрите, как меняются веса и падает ошибка.',
    action: 'Открыть обучение',
    to: `/training/${active?.id ?? ''}`,
  }
  return { steps, next, advice: active ? watching : next ? advice[next] : done }
}
