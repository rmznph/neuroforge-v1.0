/** Editing operations on the canvas. All of them return new arrays. */
import type { Edge, Node } from '@xyflow/react'
import type { Architecture, ArchitectureNode, PreparedData } from '../../types/model'
import type { Block } from './blocks'

export type BlockNode = Node<{ block: Block }, 'block'>
export type Graph = { nodes: BlockNode[]; edges: Edge[] }

const DISTANCE = 120

const connect = (source: string, target: string): Edge => ({
  id: `${source}>${target}`,
  source,
  target,
})

export function fromArchitecture({ nodes, edges }: Architecture): Graph {
  return {
    nodes: nodes.map(({ id, position, ...block }) => ({
      id,
      position,
      type: 'block',
      data: { block },
    })),
    edges: edges.map(({ source, target }) => connect(source, target)),
  }
}

export function toArchitecture({ nodes, edges }: Graph): Architecture {
  return {
    nodes: nodes.map(
      ({ id, position, data }) =>
        ({
          ...data.block,
          id,
          position: { x: Math.round(position.x), y: Math.round(position.y) },
        }) as ArchitectureNode,
    ),
    edges: edges.map(({ source, target }) => ({ source, target })),
  }
}

/** Connect two blocks. A block has one input and one output, so older connections give way. */
export function addConnection(edges: Edge[], source: string, target: string): Edge[] {
  const kept = edges.filter((edge) => edge.source !== source && edge.target !== target)
  return [...kept, connect(source, target)]
}

const nextOf = ({ nodes, edges }: Graph, id: string) => {
  const target = edges.find((edge) => edge.source === id)?.target
  return nodes.find((node) => node.id === target)
}

/** Ids from the given block to the end of its chain. */
function chainFrom(graph: Graph, start: string | undefined): string[] {
  const chain: string[] = []
  let id = start
  while (id !== undefined && !chain.includes(id)) {
    chain.push(id)
    id = nextOf(graph, id)?.id
  }
  return chain
}

/** The block after which a new one goes when nothing is selected: the last one before the output. */
function defaultAnchor({ nodes, edges }: Graph): string | undefined {
  const output = nodes.find(({ data }) => data.block.type === 'output')
  if (output) return edges.find((edge) => edge.target === output.id)?.source
  return nodes.find(({ id }) => !edges.some((edge) => edge.source === id))?.id
}

const select = (nodes: BlockNode[], id: string) =>
  nodes.map((node) => ({ ...node, selected: node.id === id }))

/** Insert a block after the anchor, into the existing connection, and select it. */
export function insertBlock(graph: Graph, block: Block, id: string, anchorId?: string): Graph {
  const { nodes, edges } = graph
  const isInput = block.type === 'input'
  const anchor = isInput
    ? undefined
    : nodes.find((node) => node.id === (anchorId ?? defaultAnchor(graph)))
  const node: BlockNode = { id, type: 'block', position: { x: 0, y: 0 }, data: { block } }

  if (!anchor) {
    // The new input goes above everything, any other block below.
    const heights = nodes.map(({ position }) => position.y)
    const y = isInput ? Math.min(DISTANCE, ...heights) - DISTANCE : Math.max(...heights, -DISTANCE) + DISTANCE
    node.position = { x: nodes[0]?.position.x ?? 0, y }
    const first = nodes.find(
      ({ id: other, data }) =>
        data.block.type !== 'input' && !edges.some((edge) => edge.target === other),
    )
    return {
      nodes: select([...nodes, node], id),
      edges: isInput && first ? addConnection(edges, id, first.id) : edges,
    }
  }

  // Nothing can follow the output, so a block added there goes before it.
  if (anchor.data.block.type === 'output' && block.type !== 'output') {
    const previous = edges.find((edge) => edge.target === anchor.id)?.source
    if (previous) return insertBlock(graph, block, id, previous)
    node.position = { x: anchor.position.x, y: anchor.position.y - DISTANCE }
    return {
      nodes: select([...nodes, node], id),
      edges: addConnection(edges, id, anchor.id),
    }
  }

  const following = nextOf(graph, anchor.id)
  node.position = { x: anchor.position.x, y: anchor.position.y + DISTANCE }
  const moved = new Set(
    following && following.position.y < node.position.y + DISTANCE
      ? chainFrom(graph, following.id).filter((other) => other !== anchor.id)
      : [],
  )
  const shifted = nodes.map((other) =>
    moved.has(other.id)
      ? { ...other, position: { x: other.position.x, y: other.position.y + DISTANCE } }
      : other,
  )
  let connected = addConnection(edges, anchor.id, id)
  if (following && block.type !== 'output') {
    connected = addConnection(connected, id, following.id)
  }
  return { nodes: select([...shifted, node], id), edges: connected }
}

/** Remove blocks and connect their neighbours to each other. */
export function removeBlocks(graph: Graph, ids: string[]): Graph {
  return ids.reduce(({ nodes, edges }, id) => {
    const previous = edges.find((edge) => edge.target === id && edge.source !== id)?.source
    const next = edges.find((edge) => edge.source === id && edge.target !== id)?.target
    const kept = edges.filter((edge) => edge.source !== id && edge.target !== id)
    return {
      nodes: nodes.filter((node) => node.id !== id),
      edges: previous && next && previous !== next ? addConnection(kept, previous, next) : kept,
    }
  }, graph)
}

/** The neighbour a block can swap places with. The input and the output stay at the ends. */
export function swapPartner(graph: Graph, id: string, direction: 'up' | 'down') {
  const partnerId =
    direction === 'down'
      ? graph.edges.find((edge) => edge.source === id)?.target
      : graph.edges.find((edge) => edge.target === id)?.source
  const isFixed = (node: BlockNode | undefined) =>
    !node || node.data.block.type === 'input' || node.data.block.type === 'output'
  const partner = graph.nodes.find((node) => node.id === partnerId)
  return isFixed(partner) || isFixed(graph.nodes.find((node) => node.id === id))
    ? undefined
    : partner
}

/** Exchange the contents of two blocks. Connections stay, and the selection follows `first`. */
export function swapBlocks(nodes: BlockNode[], first: string, second: string): BlockNode[] {
  const data = new Map(nodes.map((node) => [node.id, node.data]))
  const swapped = nodes.map((node) => {
    const other = node.id === first ? second : node.id === second ? first : undefined
    return { ...node, data: (other === undefined ? undefined : data.get(other)) ?? node.data }
  })
  return select(swapped, second)
}

/** Put every chain into a straight column. */
export function alignBlocks(graph: Graph): BlockNode[] {
  const starts = graph.nodes.filter(({ id }) => !graph.edges.some(({ target }) => target === id))
  const places = new Map<string, { x: number; y: number }>()
  let column = 0
  // Blocks on a cycle have no start, so every block is tried after the starts.
  for (const { id } of [...starts, ...graph.nodes]) {
    if (places.has(id)) continue
    const chain = chainFrom(graph, id).filter((other) => !places.has(other))
    chain.forEach((other, row) => places.set(other, { x: column * 260, y: row * DISTANCE }))
    column += 1
  }
  return graph.nodes.map((node) => ({
    ...node,
    position: places.get(node.id) ?? node.position,
  }))
}

/** Set the size of the input and the output to what the data needs. */
export function fitToData(nodes: BlockNode[], { features, classes }: PreparedData): BlockNode[] {
  return nodes.map((node) => {
    const { block } = node.data
    if (block.type === 'input') return { ...node, data: { block: { ...block, features } } }
    if (block.type === 'output') {
      return { ...node, data: { block: { ...block, units: classes ?? 1 } } }
    }
    return node
  })
}

/** Columns and blocks after them, as the canvas with neurons shows them. */
type Layers = { id: string; block: { type: string }; chips: { id: string }[] }[]

const ownerOf = (columns: Layers, id: string | undefined) =>
  columns.find((column) => column.id === id || column.chips.some((chip) => chip.id === id))

/** Add a layer with an activation after the selected layer or before the output. */
export function addLayer(
  graph: Graph,
  columns: Layers,
  selectedId: string | undefined,
  newId: () => string,
): Graph {
  const owner = ownerOf(columns, selectedId)
  // After the output the layer would go before it, that is what the default place means.
  const anchor = owner && owner.block.type !== 'output' ? (owner.chips.at(-1) ?? owner).id : undefined
  const [layer, activation] = [newId(), newId()]
  const withLayer = insertBlock(graph, { type: 'dense', units: 16 }, layer, anchor)
  const { nodes, edges } = insertBlock(withLayer, { type: 'relu' }, activation, layer)
  return { nodes: select(nodes, layer), edges }
}

/** The hidden layer that «remove layer» is about: the selected one or the last. */
export function removableLayer<T extends Layers[number]>(
  columns: T[],
  selectedId: string | undefined,
): T | undefined {
  const owner = ownerOf(columns, selectedId) as T | undefined
  if (owner?.block.type === 'dense') return owner
  return columns.filter(({ block }) => block.type === 'dense').at(-1)
}
