/** Turns a network into columns of neurons: layers with weights and the blocks after them. */
import type { Block } from '../model-builder/blocks'
import type { Architecture, ArchitectureNode } from '../../types/model'
import type { Snapshot } from '../../types/training'

export type Chip = { id: string; block: Block }

export type Column = {
  id: string
  block: Extract<Block, { type: 'input' | 'dense' | 'output' }>
  /** «Слой 1» and so on. */
  title: string
  size: number
  /** Numbers of the shown neurons. The lists below follow the same order. */
  neurons: number[]
  /** Activations and auxiliary blocks that change the signal of the layer. */
  chips: Chip[]
  values: number[] | null
  biases: number[] | null
  /** One list per shown neuron of the previous column. */
  weights: number[][] | null
}

export const SHOWN_NEURONS = 10

/** The same choice as `shown_neurons` on the server. */
export function shownNeurons(size: number): number[] {
  const count = Math.min(size, SHOWN_NEURONS)
  if (size <= SHOWN_NEURONS) return Array.from({ length: count }, (_, i) => i)
  return Array.from({ length: count }, (_, i) =>
    Math.floor((i * (size - 1)) / (SHOWN_NEURONS - 1) + 0.5),
  )
}

/** Blocks in the order the data goes through them, from the input or the first free block. */
function mainChain({ nodes, edges }: Architecture): ArchitectureNode[] {
  const isFree = ({ id }: ArchitectureNode) => !edges.some(({ target }) => target === id)
  let node = nodes.find(({ type }) => type === 'input') ?? nodes.find(isFree)
  const chain: ArchitectureNode[] = []
  while (node && !chain.includes(node)) {
    chain.push(node)
    const { id } = node
    const next = edges.find(({ source }) => source === id)?.target
    node = nodes.find((item) => item.id === next)
  }
  return chain
}

/** `leftOut` counts the blocks that are not connected to the main chain. */
export function toColumns(architecture: Architecture, snapshot?: Snapshot | null) {
  const columns: Column[] = []
  const chain = mainChain(architecture)
  let shown = 0
  let hidden = 0
  for (const { id, position: _, ...rest } of chain) {
    const block = rest as Block
    if (block.type === 'input' || block.type === 'dense' || block.type === 'output') {
      const size = block.type === 'input' ? block.features : block.units
      if (block.type === 'dense') hidden += 1
      const picture = snapshot?.layers.find((layer) => layer.id === id && layer.size === size)
      columns.push({
        id,
        block,
        title:
          block.type === 'input' ? 'Вход' : block.type === 'output' ? 'Выход' : `Слой ${hidden}`,
        size,
        neurons: picture?.neurons ?? shownNeurons(size),
        chips: [],
        values: picture?.values ?? null,
        biases: picture?.biases ?? null,
        weights: picture?.weights ?? null,
      })
      shown += 1
    } else if (columns.length > 0) {
      columns.at(-1)!.chips.push({ id, block })
      shown += 1
    }
  }
  return { columns, leftOut: architecture.nodes.length - shown }
}

/** How strong every connection is, from −1 to 1. The largest in the bundle counts as 1. */
export function strengths(from: Column, to: Column, view: 'weights' | 'signal') {
  const { weights } = to
  if (!weights) return null
  const signals = weights.map((row, i) =>
    row.map((weight) => (view === 'signal' ? weight * (from.values?.[i] ?? 0) : weight)),
  )
  const largest = Math.max(...signals.flat().map(Math.abs)) || 1
  return signals.map((row) => row.map((value) => value / largest))
}
