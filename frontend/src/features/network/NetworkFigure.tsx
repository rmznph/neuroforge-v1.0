import { Minus, Plus } from 'lucide-react'
import { memo, type ReactNode } from 'react'
import { formatCount, formatNumber, formatSignal } from '../../utils/format'
import { BLOCKS, readSetting } from '../model-builder/blocks'
import { BlockIcon } from './BlockIcon'
import { SHOWN_NEURONS, strengths, type Chip, type Column } from './columns'

const GAP_X = { tight: 104, least: 124, usual: 190, most: 280 }
const GAP_Y = 50
const RADIUS = 12
const CHIP = 34
const LABEL = 44
const FOOTER = 56
const END = 24

export type View = 'weights' | 'signal'
export type Neuron = { column: string; index: number }

type LayoutOptions = {
  /** The room for names beside the first and the last column. */
  left: number
  right: number
  isEditing?: boolean
  isNarrow?: boolean
  /** The width of the free place divided by its height. The columns spread to fill it. */
  aspect?: number
}

/** Positions of everything, with the middle of the network at the vertical zero. */
export function layout(
  columns: Column[],
  { left, right, isEditing, isNarrow, aspect }: LayoutOptions,
) {
  // The buttons under the layers must not move away from the pointer while a layer grows.
  const rows = isEditing
    ? SHOWN_NEURONS
    : Math.max(1, ...columns.map(({ neurons }) => neurons.length))
  const bottom = (rows * GAP_Y) / 2
  const heads = columns.map(
    ({ neurons, chips }) => (neurons.length * GAP_Y) / 2 + LABEL + chips.length * CHIP,
  )
  const top = Math.max(bottom, ...heads)
  const height = top + bottom + (isEditing ? FOOTER : END)
  const gaps = Math.max(columns.length - 1, 1)
  const gap = aspect
    ? Math.max(
        isNarrow ? GAP_X.tight : GAP_X.least,
        Math.min((aspect * height - left - right) / gaps, GAP_X.most),
      )
    : GAP_X.usual
  return {
    width: left + gaps * gap + right,
    height,
    top,
    bottom,
    isNarrow,
    x: (column: number) => left + column * gap,
    y: (row: number, count: number) => top + (row - (count - 1) / 2) * GAP_Y,
  }
}
type Layout = ReturnType<typeof layout>

type BundleProps = { from: Column; to: Column; index: number; place: Layout; view: View }

/** All connections between two neighbouring columns. */
const Bundle = memo(
  function Bundle({ from, to, index, place, view }: BundleProps) {
    const values = strengths(from, to, view)
    const [x1, x2] = [place.x(index) + RADIUS, place.x(index + 1) - RADIUS]
    return from.neurons.flatMap((_, i) =>
      to.neurons.map((__, j) => {
        const strength = values?.[i]?.[j]
        const size = Math.abs(strength ?? 0)
        if (strength !== undefined && size < 0.04) return null
        return (
          <line
            key={`${i}-${j}`}
            x1={x1}
            y1={place.y(i, from.neurons.length)}
            x2={x2}
            y2={place.y(j, to.neurons.length)}
            stroke={
              strength === undefined
                ? 'var(--color-seam)'
                : strength > 0
                  ? 'var(--color-teal)'
                  : 'var(--color-amber)'
            }
            strokeWidth={strength === undefined ? 1 : 0.7 + 3 * size ** 1.5}
            strokeOpacity={strength === undefined ? 0.75 : 0.1 + 0.75 * size}
          />
        )
      }),
    )
  },
  (a, b) =>
    a.from === b.from &&
    a.to === b.to &&
    a.index === b.index &&
    a.view === b.view &&
    a.place.top === b.place.top &&
    a.place.x(0) === b.place.x(0) &&
    a.place.x(1) === b.place.x(1),
)

function neuronFill(column: Column, row: number): string {
  const value = column.values?.[row]
  if (value === undefined) return 'var(--color-plate)'
  const largest = Math.max(...column.values!.map(Math.abs)) || 1
  const share = Math.round(12 + (Math.abs(value) / largest) * 80)
  return `color-mix(in oklab, var(${value < 0 ? '--color-amber' : '--color-teal'}) ${share}%, var(--color-ink))`
}

/** Sizes grow one by one, large ones by eight, so 64 is not sixty clicks away. */
export const nextSize = (size: number, direction: 1 | -1) =>
  direction > 0
    ? size < 16
      ? size + 1
      : size - (size % 8) + 8
    : size <= 16
      ? size - 1
      : size - (size % 8 || 8)

export type Editing = {
  selected: string | undefined
  /** Ids of the blocks that have an error or a warning. */
  problems: Map<string, 'error' | 'warning'>
  /** Without an id the selection is cleared. */
  onSelect: (id?: string) => void
  onResize: (id: string, size: number) => void
}

function chipText({ block }: Chip): string {
  const [setting] = BLOCKS[block.type].settings
  if (block.type === 'batch_norm' || !setting) return BLOCKS[block.type].title
  return `${BLOCKS[block.type].title} ${formatNumber(readSetting(block, setting.key))}`
}

function ChipBadge({ chip, editing }: { chip: Chip; editing: Editing | undefined }) {
  const { color } = BLOCKS[chip.block.type]
  const problem = editing?.problems.get(chip.id)
  const look = `flex h-7 items-center gap-1.5 rounded-full border bg-plate px-2.5 text-xs font-medium ${editing?.selected === chip.id ? 'ring-2 ring-chalk' : ''}`
  const style = {
    color,
    borderColor: problem === 'error' ? 'var(--color-alarm)' : `color-mix(in oklab, ${color} 65%, transparent)`,
  }
  const content = (
    <>
      <BlockIcon type={chip.block.type} />
      {chipText(chip)}
    </>
  )
  if (!editing) {
    return (
      <span className={look} style={style}>
        {content}
      </span>
    )
  }
  return (
    <button
      type="button"
      aria-pressed={editing.selected === chip.id}
      onClick={() => editing.onSelect(chip.id)}
      className={`press nopan hover:bg-raise ${look}`}
      style={style}
    >
      {content}
    </button>
  )
}

export type OutputLabel = { name: string; share?: number }

/** How much room the names beside a column need. Longer ones are cut. */
export const sideWidth = (names: string[] | undefined, extra = 0) =>
  names ? extra + Math.min(190, 40 + Math.max(4, ...names.map((name) => name.length)) * 7.8) : 70

type Props = {
  columns: Column[]
  place: Layout
  view: View
  inputs?: string[]
  outputs?: OutputLabel[]
  active?: Neuron | null
  onActive?: (neuron: Neuron | null) => void
  editing?: Editing
}

/** The network itself: neurons, connections and the names of layers. */
export function NetworkFigure({
  columns,
  place,
  view,
  inputs,
  outputs,
  active,
  onActive,
  editing,
}: Props) {
  const activeColumn = columns.findIndex(({ id }) => id === active?.column)
  /** Only the connections of the neuron under the pointer. */
  const only = (column: Column): Column => {
    const row = active!.index
    const weights = column.weights?.map((line, i) =>
      line.map((weight, j) =>
        (column.id === active!.column ? j : columns.indexOf(column) - 1 === activeColumn ? i : -1) ===
        row
          ? weight
          : 0,
      ),
    )
    return { ...column, weights: weights ?? null }
  }
  const largestShare = Math.max(...(outputs ?? []).map(({ share }) => share ?? 0))

  return (
    <div
      className="relative"
      style={{ width: place.width, height: place.height }}
      onClick={(event) => {
        const { target } = event
        if (!editing || !(target instanceof Element) || target.closest('button')) return
        editing.onSelect(target.closest('[data-column]')?.getAttribute('data-column') ?? undefined)
      }}
    >
      <svg
        width={place.width}
        height={place.height}
        role="img"
        aria-label={`Сеть. ${columns.map(({ title, size }) => `${title}: ${formatCount(size)}`).join(', ')}`}
        className="absolute inset-0 overflow-visible"
      >
        <g opacity={activeColumn >= 0 && columns[1]?.weights ? 0.16 : 1}>
          {columns.slice(1).map((to, i) => (
            <Bundle key={to.id} from={columns[i]!} to={to} index={i} place={place} view={view} />
          ))}
        </g>
        {activeColumn >= 0 &&
          columns.slice(1).map(
            (to, i) =>
              to.weights &&
              (i === activeColumn || i + 1 === activeColumn) && (
                <Bundle
                  key={to.id}
                  from={columns[i]!}
                  to={only(to)}
                  index={i}
                  place={place}
                  view={view}
                />
              ),
          )}
        {columns.map((column, c) => {
          const count = column.neurons.length
          return (
            <g key={column.id} data-column={column.id} className={editing && 'cursor-pointer'}>
              {column.neurons.map((number, row) => {
                const [x, y] = [place.x(c), place.y(row, count)]
                const isActive = active?.column === column.id && active.index === row
                const value = column.values?.[row]
                return (
                  <g
                    key={number}
                    onPointerEnter={() => onActive?.({ column: column.id, index: row })}
                    onPointerLeave={() => onActive?.(null)}
                  >
                    {/* The neuron is small, the place that reacts is not. */}
                    <circle cx={x} cy={y} r={GAP_Y / 2} fill="transparent" />
                    <circle
                      cx={x}
                      cy={y}
                      r={RADIUS}
                      fill={neuronFill(column, row)}
                      stroke={isActive ? 'var(--color-chalk)' : BLOCKS[column.block.type].color}
                      strokeWidth={isActive ? 2.5 : 1.75}
                    />
                    {value !== undefined && (
                      <text
                        x={x}
                        y={y + RADIUS + 13}
                        textAnchor="middle"
                        className="pointer-events-none fill-ash text-[11px] tabular-nums"
                        style={{ paintOrder: 'stroke', stroke: 'var(--color-ink)', strokeWidth: 4 }}
                      >
                        {formatSignal(value)}
                      </text>
                    )}
                  </g>
                )
              })}
            </g>
          )
        })}
      </svg>

      {columns.map((column, c) => {
        const count = column.neurons.length
        const top = place.y(0, count) - GAP_Y / 2
        const isSelected = editing?.selected === column.id
        const problem = editing?.problems.get(column.id)
        const title = (
          <>
            <span className={`text-sm font-semibold ${problem === 'error' ? 'text-alarm' : ''}`}>
              {column.title}
            </span>
            <span className="text-xs text-ash tabular-nums">
              {count < column.size
                ? `${place.isNarrow ? '' : 'показано '}${count} из ${formatCount(column.size)}`
                : formatCount(column.size)}
            </span>
          </>
        )
        return (
          <div key={column.id}>
            {isSelected && (
              <div
                className="pointer-events-none absolute w-20 -translate-x-1/2 rounded-3xl border border-chalk/60 bg-chalk/5"
                style={{ left: place.x(c), top: top - 2, height: count * GAP_Y + 4 }}
              />
            )}
            <div
              className="absolute flex w-36 -translate-x-1/2 -translate-y-full flex-col items-center"
              style={{ left: place.x(c), top }}
            >
              <div className="mb-1.5 flex flex-col-reverse items-center gap-1.5">
                {column.chips.map((chip) => (
                  <ChipBadge key={chip.id} chip={chip} editing={editing} />
                ))}
              </div>
              {editing ? (
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => editing.onSelect(column.id)}
                  className="press nopan flex flex-col items-center rounded-lg px-2.5 pb-1 hover:bg-raise"
                >
                  {title}
                </button>
              ) : (
                <div className="flex flex-col items-center pb-1">{title}</div>
              )}
            </div>

            {editing && (
              <div
                className="nopan absolute flex -translate-x-1/2 gap-1.5"
                style={{ left: place.x(c), top: place.top + place.bottom + 14 }}
              >
                {([-1, 1] as const).map((direction) => {
                  const next = nextSize(column.size, direction)
                  const Icon = direction < 0 ? Minus : Plus
                  return (
                    <button
                      key={direction}
                      type="button"
                      disabled={next < 1 || next > 10_000}
                      aria-label={`${column.title}: сделать ${next}`}
                      title={`Сделать ${next}`}
                      onClick={() => editing.onResize(column.id, next)}
                      className="press grid size-8 place-items-center rounded-lg border border-seam bg-raise disabled:opacity-40 hover:not-disabled:border-ash/60"
                    >
                      <Icon size={16} aria-hidden />
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}

      {inputs?.length === columns[0]?.size &&
        columns[0]!.neurons.map((number, row) => (
          <Side key={number} isLeft x={place.x(0)} y={place.y(row, columns[0]!.neurons.length)}>
            <span title={inputs![number]} className="truncate text-ash">
              {inputs![number]}
            </span>
          </Side>
        ))}
      {outputs?.length === columns.at(-1)?.size &&
        columns.at(-1)!.neurons.map((number, row) => {
          const { name, share } = outputs![number]!
          const isBest = share !== undefined && share === largestShare
          return (
            <Side
              key={number}
              x={place.x(columns.length - 1)}
              y={place.y(row, columns.at(-1)!.neurons.length)}
            >
              <span title={name} className={`truncate ${isBest ? 'font-semibold' : 'text-ash'}`}>
                {name}
              </span>
              {share !== undefined && (
                <span className={`shrink-0 tabular-nums ${isBest ? 'text-teal' : 'text-ash'}`}>
                  {Math.round(share * 100)}&nbsp;%
                </span>
              )}
            </Side>
          )
        })}
    </div>
  )
}

/** A name next to the first or the last column. */
function Side({ x, y, isLeft, children }: { x: number; y: number; isLeft?: boolean; children: ReactNode }) {
  return (
    <div
      className={`absolute flex w-40 -translate-y-1/2 gap-2 text-sm ${isLeft ? 'justify-end' : ''}`}
      style={{ left: isLeft ? x - RADIUS - 12 - 160 : x + RADIUS + 12, top: y }}
    >
      {children}
    </div>
  )
}
