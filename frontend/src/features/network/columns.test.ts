import { expect, test } from 'vitest'
import type { Architecture } from '../../types/model'
import { shownNeurons, strengths, toColumns } from './columns'
import { nextSize } from './NetworkFigure'

const at = { position: { x: 0, y: 0 } }
const architecture: Architecture = {
  nodes: [
    { id: 'out', type: 'output', units: 2, ...at },
    { id: 'drop', type: 'dropout', rate: 0.5, ...at },
    { id: 'relu', type: 'relu', ...at },
    { id: 'dense', type: 'dense', units: 64, ...at },
    { id: 'in', type: 'input', features: 3, ...at },
    { id: 'lost', type: 'tanh', ...at },
  ],
  edges: [
    { source: 'in', target: 'dense' },
    { source: 'dense', target: 'relu' },
    { source: 'relu', target: 'drop' },
    { source: 'drop', target: 'out' },
  ],
}

test('layers become columns in the order of the signal', () => {
  const { columns, leftOut } = toColumns(architecture)
  expect(columns.map(({ title, size }) => [title, size])).toEqual([
    ['Вход', 3],
    ['Слой 1', 64],
    ['Выход', 2],
  ])
  expect(columns[1]?.chips.map(({ block }) => block.type)).toEqual(['relu', 'dropout'])
  expect(leftOut).toBe(1)
})

test('large layers show the same neurons as the server', () => {
  // The expected numbers are those of neural_spec/tests/test_snapshot.py.
  expect(shownNeurons(64)).toEqual([0, 7, 14, 21, 28, 35, 42, 49, 56, 63])
  expect(shownNeurons(3)).toEqual([0, 1, 2])
})

test('a picture of another network is not used', () => {
  const layer = { neurons: [0, 1], values: [1, 2], biases: null, weights: null }
  const { columns } = toColumns(architecture, {
    layers: [
      { id: 'out', size: 2, ...layer },
      { id: 'in', size: 5, ...layer },
    ],
  })
  expect(columns[2]?.values).toEqual([1, 2])
  // The input has another size now, so the old numbers do not belong to it.
  expect(columns[0]?.values).toBeNull()
})

test('the strongest connection counts as one', () => {
  const [from, , to] = toColumns(architecture).columns
  const known = { ...to!, weights: [[1, -4], [2, 0], [0, 0]] }
  expect(strengths(from!, known, 'weights')).toEqual([[0.25, -1], [0.5, 0], [0, 0]])
  const lit = { ...from!, values: [1, -10, 0] }
  expect(strengths(lit, known, 'signal')?.[1]).toEqual([-1, -0])
  // Without weights nothing is invented.
  expect(strengths(from!, to!, 'weights')).toBeNull()
})

test('small layers change by one and large ones by eight', () => {
  expect([nextSize(4, 1), nextSize(16, 1), nextSize(20, 1), nextSize(64, 1)]).toEqual([5, 24, 24, 72])
  expect([nextSize(4, -1), nextSize(16, -1), nextSize(20, -1), nextSize(64, -1)]).toEqual([3, 15, 16, 56])
})
