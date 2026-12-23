import {
  Background,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type FitViewOptions,
  type PanelPosition,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Maximize, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Term } from '../../components/help/Term'
import { formatNumber } from '../../utils/format'
import type { Column } from './columns'
import {
  layout,
  NetworkFigure,
  sideWidth,
  type Editing,
  type Neuron,
  type OutputLabel,
  type View,
} from './NetworkFigure'

type FigureNode = Node<Parameters<typeof NetworkFigure>[0], 'figure'>

const nodeTypes = { figure: ({ data }: NodeProps<FigureNode>) => <NetworkFigure {...data} /> }

/** On a narrow screen two fingers zoom better than buttons, and there is no room for them. */
export function ZoomButtons({ fit, isNarrow }: { fit: FitViewOptions; isNarrow?: boolean }) {
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  const items = [
    ['Приблизить', ZoomIn, () => zoomIn({ duration: 180 })],
    ['Отдалить', ZoomOut, () => zoomOut({ duration: 180 })],
    ['Показать всю сеть', Maximize, () => fitView({ ...fit, duration: 250 })],
  ] as const
  return (
    <div className="flex flex-col gap-2">
      {(isNarrow ? items.slice(2) : items).map(([name, Icon, act]) => (
        <button
          key={name}
          type="button"
          aria-label={name}
          title={name}
          onClick={() => void act()}
          className="press grid size-10 place-items-center rounded-full border border-seam/70 bg-raise/90 hover:border-ash/60"
        >
          <Icon size={18} aria-hidden />
        </button>
      ))}
    </div>
  )
}

/** Exact numbers of the neuron under the pointer, always in the same corner. */
type NeuronCardProps = { column: Column; index: number; name: string | undefined }

function NeuronCard({ column, index, name }: NeuronCardProps) {
  const facts = [
    ['Сигнал', column.values?.[index]],
    ['Смещение', column.biases?.[index]],
  ] as const
  return (
    <div className="panel max-w-72 px-3.5 py-2.5 text-sm">
      <p className="font-medium wrap-anywhere">
        {column.title}, {name ?? `нейрон ${column.neurons[index]! + 1}`}
      </p>
      {facts.map(
        ([name, value]) =>
          value !== undefined && (
            <p key={name} className="flex justify-between gap-6 text-ash">
              {name} <span className="text-chalk tabular-nums">{formatNumber(value)}</span>
            </p>
          ),
      )}
    </div>
  )
}

type LegendProps = {
  view: View
  setView: ((view: View) => void) | undefined
  isNarrow: boolean
}

function Legend({ view, setView, isNarrow }: LegendProps) {
  return (
    <div className="panel flex items-center gap-x-4 px-3 py-2 text-sm">
      {setView && (
        <div role="group" aria-label="Что показывают линии" className="flex rounded-lg bg-ink p-0.5">
          {(['weights', 'signal'] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={view === item}
              onClick={() => setView(item)}
              className={`rounded-md px-2.5 py-1 ${view === item ? 'bg-raise' : 'text-ash hover:text-chalk'}`}
            >
              {item === 'weights' ? 'Веса' : 'Сигнал'}
            </button>
          ))}
        </div>
      )}
      <Term id={view === 'weights' ? 'weight' : 'signal'} />
      {(
        [
          ['bg-teal', 'плюс', '+'],
          ['bg-amber', 'минус', '−'],
        ] as const
      ).map(([color, name, sign]) => (
        <span key={name} className="flex items-center gap-2 text-ash">
          <span className={`h-[3px] w-5 rounded-full ${color}`} />
          <span className={isNarrow ? 'sr-only' : ''}>{name}</span>
          {isNarrow && <span aria-hidden>{sign}</span>}
        </span>
      ))}
    </div>
  )
}

type Padding = { top: number; right: number; bottom: number; left: number }

const PADDING: Padding = { top: 32, right: 32, bottom: 32, left: 32 }

type Props = {
  columns: Column[]
  initialView?: View
  inputs?: string[]
  outputs?: OutputLabel[]
  editing?: Editing
  /** Free space around the network for the panels above the canvas. */
  padding?: Padding
  legend?: PanelPosition
  /** The canvas is a part of a page that scrolls, so the wheel must not zoom. */
  isEmbedded?: boolean
  children?: ReactNode
}

function Canvas({
  columns,
  initialView = 'weights',
  inputs,
  outputs,
  editing,
  padding = PADDING,
  legend = 'bottom-left',
  isEmbedded = false,
  children,
}: Props) {
  const [view, setView] = useState(initialView)
  const [active, setActive] = useState<Neuron | null>(null)
  const { fitView } = useReactFlow()
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  // On a narrow screen the panels stand below the canvas, so nothing has to be left free.
  const isNarrow = size.width > 0 && size.width < 760
  // There the panels stand below the canvas, except for one row at the top and one at the bottom.
  const { top, right, bottom, left } = isNarrow
    ? { top: Math.min(padding.top, 68), right: 8, bottom: 68, left: 8 }
    : padding
  const free = [size.width - left - right, size.height - top - bottom] as const
  const place = layout(columns, {
    left: isNarrow ? 56 : sideWidth(inputs),
    right: isNarrow ? 56 : sideWidth(outputs?.map(({ name }) => name), 48),
    isNarrow,
    isEditing: editing !== undefined,
    aspect: free[0] > 0 && free[1] > 0 ? free[0] / free[1] : undefined,
  })
  const fit = useMemo(
    () => ({
      maxZoom: 1.15,
      padding: {
        top: `${top}px`,
        right: `${right}px`,
        bottom: `${bottom}px`,
        left: `${left}px`,
      } as const,
    }),
    [top, right, bottom, left],
  )

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect
      setSize({ width, height })
    })
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (size.width > 0) void fitView(fit)
  }, [fitView, fit, size, columns.length, place.width])

  const nodes: FigureNode[] = [
    {
      id: 'figure',
      type: 'figure',
      position: { x: 0, y: -place.top },
      width: place.width,
      height: place.height,
      data: {
        columns,
        place,
        view,
        inputs: isNarrow ? undefined : inputs,
        outputs: isNarrow ? undefined : outputs,
        active,
        onActive: setActive,
        editing,
      },
    },
  ]
  const activeColumn = columns.find(({ id }) => id === active?.column)
  const activeNumber = activeColumn?.neurons[active?.index ?? 0] ?? 0
  const activeName =
    activeColumn === columns[0]
      ? inputs?.[activeNumber]
      : activeColumn === columns.at(-1)
        ? outputs?.[activeNumber]?.name
        : undefined
  const hasWeights = columns.some(({ weights }) => weights)
  const hasValues = columns.some(({ values }) => values)

  return (
    <div ref={box} className="size-full">
    <ReactFlow<FigureNode>
      nodes={nodes}
      nodeTypes={nodeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      elementsSelectable={false}
      zoomOnScroll={!isEmbedded}
      preventScrolling={!isEmbedded}
      zoomOnDoubleClick={false}
      onPaneClick={() => editing?.onSelect()}
      minZoom={0.1}
      maxZoom={2.5}
      fitView
      fitViewOptions={fit}
      forceColorMode="dark"
      className="[&_.react-flow\_\_node]:!cursor-grab [&_.react-flow\_\_node]:!pointer-events-auto"
    >
      <Background gap={28} size={1.2} />
      <Panel position="bottom-right">
        <ZoomButtons fit={fit} isNarrow={isNarrow} />
      </Panel>
      {hasWeights && (
        <Panel
          position={isNarrow ? 'bottom-left' : legend}
          className={`flex gap-2 ${legend.startsWith('top') && !isNarrow ? 'flex-col items-end' : 'flex-col-reverse items-start'}`}
        >
          <Legend view={view} setView={hasValues ? setView : undefined} isNarrow={isNarrow} />
          {active && activeColumn && active.index < activeColumn.neurons.length && (
            <NeuronCard column={activeColumn} index={active.index} name={activeName} />
          )}
        </Panel>
      )}
      {children}
    </ReactFlow>
    </div>
  )
}

/** A network that can be moved, zoomed and inspected. */
export function NetworkCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  )
}
