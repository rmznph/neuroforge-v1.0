import { expect, test } from 'vitest'
import { nearest } from '../../components/charts/axes'
import { alignHistories, settingRows } from '../../pages/ComparePage'
import { groupByData } from '../../pages/ExperimentsPage'
import type { ComparedRun, Epoch, TrainingRun } from '../../types/training'
import { bestIndex, describeNetwork } from '../training/labels'
import { diagnose } from './diagnose'

type Curve = (epoch: number) => number
const history = (train: Curve, validation: Curve, accuracy: Curve = (i) => i / 100) =>
  Array.from({ length: 40 }, (_, i) => ({
    epoch: i + 1,
    train_loss: train(i),
    validation_loss: validation(i),
    train_accuracy: accuracy(i),
  })) as Epoch[]

const run = {
  status: 'completed',
  epochs_done: 40,
  config: { epochs: 40, early_stopping: null },
  metrics: { train: { accuracy: 0.95, baseline_accuracy: 0.5 } },
} as unknown as TrainingRun
const titles = (...args: Parameters<typeof diagnose>) => diagnose(...args).map(({ title }) => title)

test('good training gives no warnings', () => {
  const curve: Curve = (i) => 0.1 + Math.exp(-i / 4)
  expect(titles(run, history(curve, curve))).toEqual([])
  // Too early to judge.
  expect(titles(run, history(() => 1, () => 1).slice(0, 9))).toEqual([])
})

test('common problems are noticed', () => {
  const falling: Curve = (i) => Math.exp(-i / 10)
  const flat: Curve = (i) => 1 + 0.005 * (i % 2)
  expect(titles(run, history(flat, flat))).toEqual(['Ошибка на обучении почти не падает'])

  const rising = history(falling, (i) => 0.5 + Math.abs(i - 10) / 20)
  const overfitted = diagnose(run, rising)
  expect(overfitted.map(({ title }) => title)).toEqual(['Похоже на переобучение'])
  expect(overfitted[0]!.text).toMatch(/с эпохи 11 /)
  expect(overfitted[0]!.text).toContain('Включите раннюю остановку')
  // Nobody is told to turn on what is on.
  const stopped = { ...run, config: { ...run.config, early_stopping: 10 } }
  expect(diagnose(stopped, rising)[0]!.text).toContain('Ранняя остановка вернула веса')

  const settled: Curve = (i) => 0.6 + 0.4 * Math.exp(-i / 3)
  expect(titles(run, history(settled, settled, () => 0.6))).toEqual(['Точность почти не меняется'])
  const weak = { ...run, metrics: { train: { accuracy: 0.6, baseline_accuracy: 0.5 } } }
  expect(titles(weak, history(settled, settled))).toEqual(['Похоже на недообучение'])
  expect(titles(run, history(falling, falling))).toEqual(['Сеть ещё училась'])
  // Falls by several percent, but the curve is flat to the eye.
  const flattened: Curve = (i) => (i === 0 ? 1 : 0.02 - i / 10_000)
  expect(titles(run, history(flattened, flattened))).toEqual([])
  // It is not over yet, so nothing is said about the end.
  expect(titles({ ...run, status: 'running' }, history(falling, falling))).toEqual([])
})

test('the best value depends on the metric', () => {
  expect(bestIndex([null, 0.9, 0.95, undefined, 0.95])).toBe(2)
  expect(bestIndex([null, 3, 0, 5], true)).toBe(2)
  expect(bestIndex([null, undefined])).toBeNull()
})

test('histories of different length share one axis', () => {
  const items = (...epochs: number[]) =>
    epochs.map((epoch) => ({ epoch, train_loss: epoch })) as ComparedRun['history']
  const { epochs, values } = alignHistories([items(1, 2, 3), items(1, 3, 5)], 'train_loss')
  expect(epochs).toEqual([1, 2, 3, 5])
  expect(values).toEqual([
    [1, 2, 3, null],
    [1, null, 3, 5],
  ])
  expect(nearest([1, 3, 10], 6)).toBe(1)
})

const architecture = {
  nodes: [
    { id: 'c', type: 'output', units: 3 },
    { id: 'a', type: 'input', features: 4 },
    { id: 'b', type: 'dropout', rate: 0.5 },
  ].map((node) => ({ ...node, position: { x: 0, y: 0 } })) as ComparedRun['architecture']['nodes'],
  edges: [
    { source: 'b', target: 'c' },
    { source: 'a', target: 'b' },
  ],
}

test('a network is described in the order of its connections', () => {
  expect(describeNetwork(architecture)).toEqual(['Вход 4', 'Dropout 50\u00a0%', 'Выход 3'])
})

test('settings of different optimizers are put side by side', () => {
  const item = (optimizer: object) =>
    ({
      architecture,
      run: {
        data: { dataset: 'iris', target: 'species', rows: { train: 1, validation: 1, test: 1 } },
        version_number: 1,
        engine: 'numpy',
        task: 'classification',
        environment: null,
        config: { epochs: 1, batch_size: 1, seed: 1, early_stopping: null, loss: null, optimizer },
      },
    }) as unknown as ComparedRun
  const common = { learning_rate: 0.1, weight_decay: 0 }
  const rows = settingRows([
    item({ type: 'sgd', ...common }),
    item({ type: 'momentum', ...common, momentum: 0.9 }),
  ])
  const different = rows.filter(({ cells }) => cells[0] !== cells[1])
  expect(different).toEqual([
    { name: 'Оптимизатор', cells: ['SGD', 'SGD с импульсом'] },
    { name: 'Импульс', cells: ['—', '0,9'] },
  ])
})

test('runs are grouped by their data', () => {
  const on = (preparation_id: string | null) =>
    ({ preparation_id, data: {}, task: 'regression' }) as TrainingRun
  const groups = groupByData([on('a'), on(null), on('b'), on('a'), on(null)])
  expect(groups.map(([, runs]) => runs.length)).toEqual([2, 2, 1])
})
