import type { Epoch, TrainingRun } from '../../types/training'
import { isActive } from '../training/labels'

export type Advice = { title: string; text: string }

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

/**
 * Signs of common problems. They are guesses by the shape of the curves, so the wording
 * must never sound like a proven cause.
 */
export function diagnose(run: TrainingRun, epochs: Epoch[]): Advice[] {
  if (epochs.length < 10) return []
  const advice: Advice[] = []

  // Single epochs jump, so averages of neighbours are compared.
  const size = Math.max(3, Math.floor(epochs.length / 20))
  const average = (key: 'train_loss' | 'validation_loss', end: number) =>
    mean(epochs.slice(Math.max(0, end - size), end).map((item) => item[key] ?? NaN))
  const end = epochs.length
  const trainEnd = average('train_loss', end)
  const isStuck = trainEnd > epochs[0]!.train_loss * 0.98
  if (isStuck) {
    advice.push({
      title: 'Ошибка на обучении почти не падает',
      text: 'Возможно, не подходит скорость обучения: попробуйте увеличить или уменьшить её в 10 раз. Ещё посмотрите на градиенты слоёв: если они около нуля, замените Sigmoid и Tanh на ReLU.',
    })
  }

  const hasValidation = epochs[0]!.validation_loss !== null
  let isOverfitted = false
  if (hasValidation) {
    let best = size
    for (let i = size; i <= end; i += 1) {
      if (average('validation_loss', i) < average('validation_loss', best)) best = i
    }
    const validationEnd = average('validation_loss', end)
    isOverfitted =
      validationEnd > average('validation_loss', best) * 1.1 &&
      validationEnd > trainEnd &&
      trainEnd < average('train_loss', best)
    if (isOverfitted) {
      // The average belongs to the middle of its epochs.
      const middle = epochs[best - Math.ceil(size / 2)]!.epoch
      advice.push({
        title: 'Похоже на переобучение',
        text: `Примерно с эпохи ${middle} ошибка на валидации растёт, хотя на обучении падает: сеть запоминает примеры вместо закономерностей. ${
          run.config.early_stopping === null
            ? 'Включите раннюю остановку, добавьте'
            : 'Ранняя остановка вернула веса лучшей эпохи. Чтобы сеть училась дольше, добавьте'
        } Dropout или возьмите сеть поменьше.`,
      })
    }
  }

  const accuracies = epochs.map((item) => item.train_accuracy).filter((value) => value !== null)
  if (!isStuck && accuracies.length > 0) {
    const highest = accuracies.reduce((a, b) => Math.max(a, b))
    const lowest = accuracies.reduce((a, b) => Math.min(a, b))
    if (highest - lowest < 0.005 && highest < 0.99) {
      advice.push({
        title: 'Точность почти не меняется',
        text: 'Возможно, сеть всегда отвечает одним и тем же классом. Проверьте, есть ли в данных столбцы, связанные с ответом, и примерно ли поровну строк в классах.',
      })
    }
  }

  const { status, metrics, config, epochs_done } = run
  if (isActive(run) || isStuck) return advice

  const { accuracy, baseline_accuracy: baseline, r2 } = metrics?.train ?? {}
  // The share of the way from a trivial answer to perfect ones.
  const skill =
    accuracy != null && baseline != null && baseline < 1
      ? (accuracy - baseline) / (1 - baseline)
      : (r2 ?? null)
  if (skill !== null && skill < 0.3) {
    advice.push({
      title: 'Похоже на недообучение',
      text: 'Даже на обучающих строках сеть отвечает ненамного лучше, чем самый простой ответ «всегда одно и то же». Попробуйте больше нейронов или эпох. Если не поможет, вероятно, в данных мало сведений об ответе.',
    })
  }

  const key = hasValidation ? 'validation_loss' : 'train_loss'
  const before = average(key, end - Math.max(size, Math.floor(end / 10)))
  const isFinished = status === 'completed' && epochs_done === config.epochs
  const gain = before - average(key, end)
  // A tiny gain compared with the whole way means that the curve is already flat.
  const isNoticeable = gain > before * 0.02 && gain > epochs[0]![key]! * 0.005
  if (isFinished && !isOverfitted && isNoticeable) {
    advice.push({
      title: 'Сеть ещё училась',
      text: 'К последней эпохе ошибка продолжала падать. Запустите обучение с большим числом эпох, результат может стать лучше.',
    })
  }
  return advice
}
