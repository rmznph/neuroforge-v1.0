import type { ArchitectureNode } from '../../types/model'

type WithoutPlace<T> = T extends unknown ? Omit<T, 'id' | 'position'> : never

/** Type and settings of a block, without its place on the canvas. */
export type Block = WithoutPlace<ArchitectureNode>
export type BlockType = Block['type']

export type Setting = {
  key: string
  label: string
  hint?: string
  min: number
  max: number
  integer?: boolean
}

type BlockInfo = {
  title: string
  description: string
  /** Colour of the group, the same as in the drawing on the sign-in page. */
  color: string
  initial: Block
  settings: Setting[]
}

const size = (key: string, label: string, hint?: string): Setting => ({
  key,
  label,
  hint,
  min: 1,
  max: 10_000,
  integer: true,
})

const ACTIVATION = 'var(--color-violet)'
const REGULARISATION = 'var(--color-ash)'

export const BLOCKS: Record<BlockType, BlockInfo> = {
  input: {
    title: 'Вход',
    description: 'Числа, которые получает сеть.',
    color: 'var(--color-straw)',
    initial: { type: 'input', features: 10 },
    settings: [size('features', 'Количество чисел')],
  },
  dense: {
    title: 'Dense',
    description: 'Полносвязный слой: каждый нейрон связан со всеми входами.',
    color: 'var(--color-bronze)',
    initial: { type: 'dense', units: 32 },
    settings: [size('units', 'Количество нейронов')],
  },
  relu: {
    title: 'ReLU',
    description: 'Отрицательные числа заменяет нулём. Хороший выбор по умолчанию.',
    color: ACTIVATION,
    initial: { type: 'relu' },
    settings: [],
  },
  leaky_relu: {
    title: 'Leaky ReLU',
    description: 'Как ReLU, но отрицательные числа не обнуляет, а уменьшает.',
    color: ACTIVATION,
    initial: { type: 'leaky_relu', slope: 0.01 },
    settings: [
      { key: 'slope', label: 'Наклон', hint: 'Множитель отрицательных чисел', min: 0, max: 1 },
    ],
  },
  gelu: {
    title: 'GELU',
    description: 'Плавный вариант ReLU.',
    color: ACTIVATION,
    initial: { type: 'gelu' },
    settings: [],
  },
  tanh: {
    title: 'Tanh',
    description: 'Сжимает числа в диапазон от −1 до 1.',
    color: ACTIVATION,
    initial: { type: 'tanh' },
    settings: [],
  },
  sigmoid: {
    title: 'Sigmoid',
    description: 'Сжимает числа в диапазон от 0 до 1.',
    color: ACTIVATION,
    initial: { type: 'sigmoid' },
    settings: [],
  },
  softmax: {
    title: 'Softmax',
    description: 'Превращает числа в доли, которые в сумме дают 1.',
    color: ACTIVATION,
    initial: { type: 'softmax' },
    settings: [],
  },
  dropout: {
    title: 'Dropout',
    description: 'Во время обучения случайно отключает часть нейронов. Помогает от переобучения.',
    color: REGULARISATION,
    initial: { type: 'dropout', rate: 0.2 },
    settings: [
      { key: 'rate', label: 'Доля отключаемых', hint: 'От 0 до 0,95', min: 0, max: 0.95 },
    ],
  },
  batch_norm: {
    title: 'BatchNorm',
    description: 'Выравнивает масштаб чисел внутри сети. Ускоряет обучение.',
    color: REGULARISATION,
    initial: { type: 'batch_norm', momentum: 0.1, epsilon: 0.00001 },
    settings: [
      {
        key: 'momentum',
        label: 'Momentum',
        hint: 'Доля нового батча в накопленной статистике',
        min: 0.001,
        max: 1,
      },
      {
        key: 'epsilon',
        label: 'Epsilon',
        hint: 'Защита от деления на ноль',
        min: 1e-12,
        max: 0.1,
      },
    ],
  },
  flatten: {
    title: 'Flatten',
    description: 'Вытягивает данные в одну строку. Пригодится для изображений.',
    color: REGULARISATION,
    initial: { type: 'flatten' },
    settings: [],
  },
  output: {
    title: 'Выход',
    description: 'Последний полносвязный слой, выдаёт ответ сети.',
    color: 'var(--color-steel)',
    initial: { type: 'output', units: 2 },
    settings: [size('units', 'Количество чисел', 'По одному на класс, для регрессии одно')],
  },
}

export const GROUPS: { title: string; types: BlockType[] }[] = [
  { title: 'Основа', types: ['input', 'dense', 'output'] },
  { title: 'Активации', types: ['relu', 'leaky_relu', 'gelu', 'tanh', 'sigmoid', 'softmax'] },
  { title: 'Вспомогательные', types: ['dropout', 'batch_norm', 'flatten'] },
]

export const readSetting = (block: Block, key: string) =>
  (block as Record<string, unknown>)[key] as number

export const writeSetting = (block: Block, key: string, value: number) =>
  ({ ...block, [key]: value }) as Block
