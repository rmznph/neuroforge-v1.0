import { expect, test } from 'vitest'
import { toColumns } from '../network/columns'
import type { Block } from './blocks'
import {
  addConnection,
  addLayer,
  alignBlocks,
  fitToData,
  fromArchitecture,
  insertBlock,
  removableLayer,
  removeBlocks,
  swapBlocks,
  swapPartner,
  toArchitecture,
  type Graph,
} from './graph'

const DROPOUT: Block = { type: 'dropout', rate: 0.5 }

const graph = fromArchitecture({
  nodes: [
    { id: 'in', type: 'input', features: 4, position: { x: 0, y: 0 } },
    { id: 'dense', type: 'dense', units: 8, position: { x: 0, y: 120 } },
    { id: 'relu', type: 'relu', position: { x: 0, y: 240 } },
    { id: 'out', type: 'output', units: 3, position: { x: 0, y: 360 } },
  ],
  edges: [
    { source: 'in', target: 'dense' },
    { source: 'dense', target: 'relu' },
    { source: 'relu', target: 'out' },
  ],
})

/** Ids in the order of connections, starting from the input. */
function path({ edges }: Graph, start = 'in') {
  const result = [start]
  for (let edge = edges.find((e) => e.source === start); edge; ) {
    result.push(edge.target)
    const { target } = edge
    edge = edges.find((e) => e.source === target)
  }
  return result
}

const heights = ({ nodes }: Graph) =>
  Object.fromEntries(nodes.map(({ id, position }) => [id, position.y]))

test('architecture survives conversion in both directions', () => {
  expect(fromArchitecture(toArchitecture(graph))).toEqual(graph)
})

test('a new block goes into the connection after the selected one', () => {
  const result = insertBlock(graph, DROPOUT, 'new', 'dense')
  expect(path(result)).toEqual(['in', 'dense', 'new', 'relu', 'out'])
  expect(heights(result)).toEqual({ in: 0, dense: 120, new: 240, relu: 360, out: 480 })
  expect(result.nodes.filter(({ selected }) => selected).map(({ id }) => id)).toEqual(['new'])
})

test('without a selection, or after the output, a block goes before the output', () => {
  const expected = ['in', 'dense', 'relu', 'new', 'out']
  expect(path(insertBlock(graph, DROPOUT, 'new'))).toEqual(expected)
  expect(path(insertBlock(graph, DROPOUT, 'new', 'out'))).toEqual(expected)
})

test('a network can be built from an empty canvas in any order', () => {
  const blocks: [string, Block][] = [
    ['dense', { type: 'dense', units: 8 }],
    ['out', { type: 'output', units: 2 }],
    ['in', { type: 'input', features: 4 }],
  ]
  const result = blocks.reduce<Graph>(
    (current, [id, block]) => insertBlock(current, block, id),
    { nodes: [], edges: [] },
  )
  expect(path(result)).toEqual(['in', 'dense', 'out'])
})

test('removing blocks closes the gap', () => {
  expect(path(removeBlocks(graph, ['dense']))).toEqual(['in', 'relu', 'out'])
  expect(path(removeBlocks(graph, ['relu', 'dense']))).toEqual(['in', 'out'])
  expect(removeBlocks(graph, ['in']).edges).toHaveLength(2)
})

test('a new connection replaces the old ones at both ends', () => {
  const edges = addConnection(graph.edges, 'in', 'relu')
  expect(edges.map(({ id }) => id)).toEqual(['relu>out', 'in>relu'])
})

test('neighbours swap places, but not with the ends', () => {
  expect(swapPartner(graph, 'dense', 'down')?.id).toBe('relu')
  expect(swapPartner(graph, 'dense', 'up')).toBeUndefined()
  expect(swapPartner(graph, 'relu', 'down')).toBeUndefined()
  const nodes = swapBlocks(graph.nodes, 'dense', 'relu')
  expect(nodes.map(({ data }) => data.block.type)).toEqual(['input', 'relu', 'dense', 'output'])
  expect(nodes.find(({ selected }) => selected)?.data.block.type).toBe('dense')
})

test('alignment handles separate chains and cycles', () => {
  const cycle = { ...graph, edges: [...graph.edges.slice(0, 2), ...addConnection([], 'relu', 'dense')] }
  const places = alignBlocks(cycle).map(({ position }) => `${position.x},${position.y}`)
  expect(new Set(places).size).toBe(4)
})

test('ends are fitted to the data', () => {
  const data = { id: '', dataset_name: '', target: '', created_at: '' }
  const nodes = fitToData(graph.nodes, { ...data, task: 'regression', features: 9, classes: null })
  expect(nodes[0]?.data.block).toEqual({ type: 'input', features: 9 })
  expect(nodes[3]?.data.block).toEqual({ type: 'output', units: 1 })
})

test('a layer comes with an activation and goes after the selected one', () => {
  const ids = ['new', 'act']
  const columns = toColumns(toArchitecture(graph)).columns
  const add = (selected?: string) => {
    const left = [...ids]
    return addLayer(graph, columns, selected, () => left.shift()!)
  }
  expect(path(add())).toEqual(['in', 'dense', 'relu', 'new', 'act', 'out'])
  // Not between the layer and its own activation.
  expect(path(add('dense'))).toEqual(['in', 'dense', 'relu', 'new', 'act', 'out'])
  expect(path(add('in'))).toEqual(['in', 'new', 'act', 'dense', 'relu', 'out'])
  expect(path(add('out'))).toEqual(['in', 'dense', 'relu', 'new', 'act', 'out'])
  expect(add().nodes.filter(({ selected }) => selected).map(({ id }) => id)).toEqual(['new'])
})

test('only a hidden layer can be taken away', () => {
  const { columns } = toColumns(toArchitecture(graph))
  expect(removableLayer(columns, 'relu')?.id).toBe('dense')
  expect(removableLayer(columns, 'out')?.id).toBe('dense')
  const bare = toColumns(toArchitecture(removeBlocks(graph, ['dense', 'relu'])))
  expect(removableLayer(bare.columns, undefined)).toBeUndefined()
})
