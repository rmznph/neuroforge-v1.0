import type { Optimizer, TrainingRun } from '../../types/training'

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
