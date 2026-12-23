import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import {
  Background,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  AlignHorizontalJustifyCenter,
  ArrowRight,
  Check,
  CircleAlert,
  Minus,
  Plus,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Term } from '../../components/help/Term'
import { Button, buttonClass } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { useDebounced } from '../../hooks/useDebounced'
import { describeError } from '../../services/api'
import { saveVersion, validateModel } from '../../services/models'
import type { Analysis, Architecture, Model, PreparedData } from '../../types/model'
import { formatCount } from '../../utils/format'
import { toColumns } from '../network/columns'
import { NetworkCanvas, ZoomButtons } from '../network/NetworkCanvas'
import { AnalysisContext, BlockCard } from './BlockCard'
import { BLOCKS, writeSetting, type Block, type BlockType } from './blocks'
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
import { Palette } from './Palette'
import { Properties } from './Properties'

const nodeTypes = { block: BlockCard }

const FIT_OPTIONS = { maxZoom: 1, padding: { top: '88px', x: '32px', bottom: '32px' } } as const

const VIEW_KEY = 'neuroforge:builder-view'
type BuilderView = 'network' | 'scheme'

const ariaLabels = {
  'node.a11yDescription.default':
    'Enter выбирает блок, стрелки двигают его, Delete удаляет, Escape снимает выбор.',
  'edge.a11yDescription.default': 'Enter выбирает соединение, Delete удаляет его.',
  'handle.ariaLabel': 'Точка соединения',
}

/** Whether the network can be trained, and what to fix if not. */
function Status({ analysis, error }: { analysis: Analysis | undefined; error: unknown }) {
  if (error) return <span className="text-alarm">{describeError(error)}</span>
  if (!analysis) return <>Проверяем…</>
  const errors = analysis.issues.filter(({ severity }) => severity === 'error').length
  const warnings = analysis.issues.length - errors
  const [Icon, color, text] =
    errors > 0
      ? ([CircleAlert, 'text-alarm', `Сеть нельзя обучать, ошибок: ${errors}`] as const)
      : warnings > 0
        ? ([TriangleAlert, 'text-amber', `Сеть готова, предупреждений: ${warnings}`] as const)
        : ([Check, 'text-teal', 'Сеть готова к обучению'] as const)
  return (
    <span className="flex items-center gap-2">
      <Icon size={18} aria-hidden className={`shrink-0 ${color}`} /> {text}
    </span>
  )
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

  const { columns, leftOut } = useMemo(
    () => toColumns(JSON.parse(structure) as Architecture),
    [structure],
  )
  const layerToRemove = removableLayer(columns, selected?.id)
  const [view, setView] = useState<BuilderView>(() =>
    localStorage.getItem(VIEW_KEY) === 'scheme' ? 'scheme' : 'network',
  )
  const show = (next: BuilderView) => {
    localStorage.setItem(VIEW_KEY, next)
    setView(next)
  }
  const selectNode = (id?: string) =>
    setNodes(nodes.map((node) => ({ ...node, selected: node.id === id })))

  const needsFitting =
    data &&
    nodes.some(({ data: { block } }) =>
      block.type === 'input'
        ? block.features !== data.features
        : block.type === 'output' &&
          block.units !== (data.classes ?? 1) &&
          !(data.classes === 2 && block.units === 1),
    )

  const toolbar = (
    <Panel position="top-center" className="panel nopan flex items-center gap-1 p-1 max-sm:max-w-[calc(100%-1rem)] max-sm:overflow-x-auto">
      <div role="group" aria-label="Вид" className="flex rounded-lg bg-ink p-0.5 text-sm">
        {(['network', 'scheme'] as const).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={view === item}
            onClick={() => show(item)}
            className={`rounded-md px-3 py-1.5 font-medium ${view === item ? 'bg-raise' : 'text-ash hover:text-chalk'}`}
          >
            {item === 'network' ? 'Сеть' : 'Схема'}
          </button>
        ))}
      </div>
      {view === 'network' ? (
        <>
          <Button
            variant="quiet"
            size="small"
            aria-label="Добавить слой"
            onClick={() =>
              setGraph(addLayer(graph, columns, selected?.id, () => crypto.randomUUID()))
            }
          >
            <Plus size={16} aria-hidden />
            <span>
              <span className="max-sm:hidden">Добавить </span>слой
            </span>
          </Button>
          <Button
            variant="quiet"
            size="small"
            aria-label="Убрать слой"
            disabled={!layerToRemove}
            title={layerToRemove && `Уберёт «${layerToRemove.title}»`}
            onClick={() =>
              layerToRemove &&
              setGraph(
                removeBlocks(graph, [layerToRemove.id, ...layerToRemove.chips.map(({ id }) => id)]),
              )
            }
          >
            <Minus size={16} aria-hidden />
            <span>
              <span className="max-sm:hidden">Убрать </span>слой
            </span>
          </Button>
        </>
      ) : (
        <Button
          variant="quiet"
          size="small"
          onClick={() => {
            setNodes(alignBlocks(graph))
            requestAnimationFrame(() => void fitView(FIT_OPTIONS))
          }}
        >
          <AlignHorizontalJustifyCenter size={16} aria-hidden /> Выровнять
        </Button>
      )}
    </Panel>
  )

  return (
    <AnalysisContext value={analysis}>
      <div className="grid border-y border-seam/50 bg-plate/40 lg:min-h-0 lg:flex-1 lg:grid-cols-[11.5rem_minmax(0,1fr)_18rem] lg:grid-rows-[minmax(0,1fr)]">
        <div data-tour="palette" className="min-w-0 lg:overflow-y-auto">
          <Palette onAdd={(type: BlockType) => add(BLOCKS[type].initial)} />
        </div>

        <div
          data-tour="canvas"
          className="h-[62dvh] border-y border-seam/50 bg-ink lg:h-auto lg:border-x lg:border-y-0"
          onKeyDown={(event) => {
            if (view !== 'network' || !selected) return
            if (event.key === 'Delete' || event.key === 'Backspace') {
              setGraph(removeBlocks(graph, [selected.id]))
            }
          }}
        >
          {view === 'network' ? (
            <NetworkCanvas
              columns={columns}
              padding={{ top: 80, right: 40, bottom: 20, left: 40 }}
              editing={{
                selected: selected?.id,
                problems: new Map(
                  analysis?.issues.flatMap(({ node_id, severity }) =>
                    node_id ? [[node_id, severity] as const] : [],
                  ),
                ),
                onSelect: selectNode,
                onResize: (id, size) => {
                  const block = nodes.find((node) => node.id === id)?.data.block
                  if (!block) return
                  change(id, writeSetting(block, block.type === 'input' ? 'features' : 'units', size))
                },
              }}
            >
              {toolbar}
              {leftOut > 0 && (
                <Panel position="bottom-left" className="panel max-w-72 px-3.5 py-2.5 text-sm">
                  Не соединены с сетью и не показаны блоки: {leftOut}.{' '}
                  <button
                    type="button"
                    onClick={() => show('scheme')}
                    className="text-teal underline underline-offset-4"
                  >
                    Соединить на схеме
                  </button>
                </Panel>
              )}
            </NetworkCanvas>
          ) : (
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
              <Background gap={28} size={1.2} />
              {toolbar}
              <Panel position="bottom-right">
                <ZoomButtons fit={FIT_OPTIONS} />
              </Panel>
            </ReactFlow>
          )}
        </div>

        <aside data-tour="properties" aria-label="Свойства" className="p-4 lg:overflow-y-auto">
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
              <h2 className="text-base font-semibold text-chalk">Настройки</h2>
              <p>Нажмите на слой или активацию, чтобы изменить настройки.</p>
              <p>Новый блок встаёт после выбранного, а если ничего не выбрано, перед выходом.</p>
              {view === 'scheme' && (
                <p>
                  Чтобы соединить блоки, протяните линию от нижней точки одного к верхней точке
                  другого. Выбранное соединение или блок удаляет клавиша Delete.
                </p>
              )}
            </div>
          )}
        </aside>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-4 px-4 py-3 lg:px-6">
        <div data-tour="summary" className="min-w-0 flex-1 basis-80 text-sm">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <p role="status" className="text-base font-medium">
              <Status analysis={analysis} error={validation.error} />
            </p>
            <p className="flex items-center gap-1.5 text-ash tabular-nums">
              Блоков: {nodes.length}, параметров: {formatCount(analysis?.parameters ?? 0)}
              <Term id="parameters" />
            </p>
          </div>
          {analysis && analysis.issues.length > 0 && (
            <ul className="mt-1.5 space-y-1 lg:max-h-20 lg:overflow-y-auto">
              {analysis.issues.map(({ node_id, message, severity }) => (
                <li key={`${node_id}${message}`}>
                  <button
                    type="button"
                    disabled={!node_id}
                    onClick={() => selectNode(node_id ?? undefined)}
                    className={`text-left ${node_id ? 'underline decoration-seam underline-offset-4 hover:decoration-current' : ''} ${severity === 'error' ? 'text-alarm' : 'text-amber'}`}
                  >
                    {message}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {save.isError && (
            <div className="mt-1.5">
              <ErrorMessage>{describeError(save.error)}</ErrorMessage>
            </div>
          )}
        </div>
        <div data-tour="train" className="flex flex-wrap items-center gap-3">
          {needsFitting && (
            <Button variant="secondary" onClick={() => setNodes(fitToData(nodes, data))}>
              Подогнать под данные
            </Button>
          )}
          <Button
            variant={isDirty ? 'primary' : 'secondary'}
            onClick={() => save.mutate(current)}
            disabled={!isDirty || save.isPending}
          >
            {isDirty ? 'Сохранить версию' : 'Сохранено'}
          </Button>
          <Link
            to={`/models/${model.id}/training`}
            className={buttonClass({ variant: isDirty ? 'secondary' : 'primary' })}
          >
            К обучению <ArrowRight size={18} aria-hidden />
          </Link>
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
