import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import {
  Background,
  Controls,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { useDebounced } from '../../hooks/useDebounced'
import { describeError } from '../../services/api'
import { saveVersion, validateModel } from '../../services/models'
import type { Architecture, Model, PreparedData } from '../../types/model'
import { formatCount } from '../../utils/format'
import { AnalysisContext, BlockCard } from './BlockCard'
import { BLOCKS, type Block, type BlockType } from './blocks'
import {
  addConnection,
  alignBlocks,
  fitToData,
  fromArchitecture,
  insertBlock,
  removeBlocks,
  swapBlocks,
  swapPartner,
  toArchitecture,
  type Graph,
} from './graph'
import { Palette } from './Palette'
import { Properties } from './Properties'

const nodeTypes = { block: BlockCard }

const FIT_OPTIONS = { maxZoom: 1, padding: '32px' } as const

const ariaLabels = {
  'node.a11yDescription.default':
    'Enter выбирает блок, стрелки двигают его, Delete удаляет, Escape снимает выбор.',
  'edge.a11yDescription.default': 'Enter выбирает соединение, Delete удаляет его.',
  'controls.ariaLabel': 'Масштаб',
  'controls.zoomIn.ariaLabel': 'Приблизить',
  'controls.zoomOut.ariaLabel': 'Отдалить',
  'controls.fitView.ariaLabel': 'Показать всю сеть',
  'handle.ariaLabel': 'Точка соединения',
}

type Props = {
  model: Model
  architecture: Architecture
  data: PreparedData | undefined
  onDirtyChange: (isDirty: boolean) => void
  onSaved: (number: number, architecture: Architecture) => void
}

function Editor({ model, architecture, data, onDirtyChange, onSaved }: Props) {
  const [initial] = useState(() => fromArchitecture(architecture))
  const [nodes, setNodes, onNodesChange] = useNodesState(initial.nodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initial.edges)
  const { fitView } = useReactFlow()
  const graph: Graph = { nodes, edges }

  const setGraph = (next: Graph) => {
    setNodes(next.nodes)
    setEdges(next.edges)
  }

  const current = JSON.stringify(toArchitecture(graph))
  const [saved, setSaved] = useState(current)
  const isDirty = current !== saved
  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange])

  // Moving a block changes nothing in the network, so positions are left out of the check.
  const structure = useMemo(() => {
    const { nodes: blocks, edges: connections } = toArchitecture({ nodes, edges })
    return JSON.stringify({
      nodes: blocks.map((block) => ({ ...block, position: { x: 0, y: 0 } })),
      edges: connections,
    })
  }, [nodes, edges])
  const checked = useDebounced(structure, 150)
  const validation = useQuery({
    queryKey: ['analysis', model.id, model.task, model.preparation_id, checked],
    queryFn: () => validateModel(model.id, JSON.parse(checked) as Architecture),
    placeholderData: keepPreviousData,
  })
  const analysis = validation.data

  const save = useMutation({
    mutationFn: (json: string) => saveVersion(model.id, JSON.parse(json) as Architecture),
    onSuccess: ({ number }, json) => {
      setSaved(json)
      onSaved(number, JSON.parse(json) as Architecture)
    },
  })

  const selectedNodes = nodes.filter(({ selected }) => selected)
  const selected = selectedNodes.length === 1 ? selectedNodes[0] : undefined

  const add = (block: Block) =>
    setGraph(insertBlock(graph, block, crypto.randomUUID(), selected?.id))
  const change = (id: string, block: Block) =>
    setNodes(nodes.map((node) => (node.id === id ? { ...node, data: { block } } : node)))
  const mover = (direction: 'up' | 'down') => {
    const partner = selected && swapPartner(graph, selected.id, direction)
    return partner && (() => setNodes(swapBlocks(nodes, selected.id, partner.id)))
  }

  const errors = analysis?.issues.filter(({ severity }) => severity === 'error').length ?? 0
  const warnings = (analysis?.issues.length ?? 0) - errors
  const needsFitting =
    data &&
    nodes.some(({ data: { block } }) =>
      block.type === 'input'
        ? block.features !== data.features
        : block.type === 'output' &&
          block.units !== (data.classes ?? 1) &&
          !(data.classes === 2 && block.units === 1),
    )

  return (
    <AnalysisContext value={analysis}>
      <div className="grid border-y border-seam/60 lg:min-h-0 lg:flex-1 lg:grid-cols-[12rem_minmax(0,1fr)_18rem] lg:grid-rows-[minmax(0,1fr)]">
        <div className="lg:overflow-y-auto">
          <Palette onAdd={(type: BlockType) => add(BLOCKS[type].initial)} />
        </div>

        <div className="h-[60dvh] border-y border-seam/60 lg:h-auto lg:border-x lg:border-y-0">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={({ source, target }) => setEdges(addConnection(edges, source, target))}
            onBeforeDelete={({ nodes: removed, edges: cut }) => {
              if (removed.length === 0) return Promise.resolve({ nodes: [], edges: cut })
              setGraph(
                removeBlocks(
                  graph,
                  removed.map(({ id }) => id),
                ),
              )
              return Promise.resolve(false)
            }}
            deleteKeyCode={['Delete', 'Backspace']}
            ariaLabelConfig={ariaLabels}
            forceColorMode="dark"
            minZoom={0.2}
            fitView
            fitViewOptions={FIT_OPTIONS}
          >
            <Background gap={24} />
            <Controls showInteractive={false} fitViewOptions={FIT_OPTIONS} />
            <Panel position="top-right">
              <Button
                variant="secondary"
                onClick={() => {
                  setNodes(alignBlocks(graph))
                  requestAnimationFrame(() => void fitView(FIT_OPTIONS))
                }}
              >
                Выровнять
              </Button>
            </Panel>
          </ReactFlow>
        </div>

        <aside aria-label="Свойства" className="p-4 lg:overflow-y-auto">
          {selected ? (
            <Properties
              key={selected.id}
              node={selected}
              analysis={analysis}
              onChange={(block) => change(selected.id, block)}
              onMoveUp={mover('up')}
              onMoveDown={mover('down')}
              onDuplicate={() => add(selected.data.block)}
              onRemove={() => setGraph(removeBlocks(graph, [selected.id]))}
            />
          ) : (
            <div className="space-y-3 text-sm text-ash">
              <p>Нажмите на блок, чтобы изменить его настройки.</p>
              <p>Новый блок встаёт после выбранного, а если ничего не выбрано, перед выходом.</p>
              <p>
                Чтобы соединить блоки, протяните линию от нижней точки одного к верхней точке
                другого. Выбранное соединение или блок удаляет клавиша Delete.
              </p>
            </div>
          )}
        </aside>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4 px-5 py-4">
        <div className="min-w-0 flex-1 basis-80 space-y-1.5 text-sm">
          <p role="status" className="text-base font-medium">
            {validation.isError ? (
              <span className="text-alarm">{describeError(validation.error)}</span>
            ) : !analysis ? (
              'Проверяем…'
            ) : errors > 0 ? (
              <span className="text-alarm">Сеть нельзя обучать, ошибок: {errors}</span>
            ) : warnings > 0 ? (
              <span className="text-straw">Сеть готова, предупреждений: {warnings}</span>
            ) : (
              'Сеть готова к обучению'
            )}
          </p>
          <p className="text-ash">
            Блоков: {nodes.length}, параметров: {formatCount(analysis?.parameters ?? 0)}
          </p>
          <ul className="space-y-1 lg:max-h-24 lg:overflow-y-auto">
            {analysis?.issues.map(({ node_id, message, severity }) => (
              <li key={`${node_id}${message}`}>
                <button
                  type="button"
                  disabled={!node_id}
                  onClick={() =>
                    setNodes(nodes.map((node) => ({ ...node, selected: node.id === node_id })))
                  }
                  className={`text-left ${node_id ? 'underline decoration-seam underline-offset-4' : ''} ${severity === 'error' ? 'text-alarm' : 'text-straw'}`}
                >
                  {message}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {save.isError && <ErrorMessage>{describeError(save.error)}</ErrorMessage>}
          {needsFitting && (
            <Button variant="secondary" onClick={() => setNodes(fitToData(nodes, data))}>
              Подогнать под данные
            </Button>
          )}
          <Button onClick={() => save.mutate(current)} disabled={!isDirty || save.isPending}>
            {isDirty ? 'Сохранить версию' : 'Сохранено'}
          </Button>
        </div>
      </div>
    </AnalysisContext>
  )
}

export function ModelBuilder(props: Props) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  )
}
