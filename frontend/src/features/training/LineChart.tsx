import { useEffect, useRef, useState } from 'react'

export type Series = { name: string; color: string; values: (number | null)[] }

type Props = {
  title: string
  /** One per point, growing. */
  epochs: number[]
  series: Series[]
  format: (value: number) => string
  /** Fixed limits of the vertical axis. By default it fits the values. */
  domain?: [number, number]
}

const HEIGHT = 240
const MARGIN = { top: 10, right: 12, bottom: 26, left: 58 }

/** Round steps of 1, 2 or 5 that cover the range. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  const range = max - min || Math.abs(max) || 1
  const power = 10 ** Math.floor(Math.log10(range / count))
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => range / n <= count) ?? range
  const ticks = []
  for (let i = Math.floor(min / step); ; i += 1) {
    // Multiplying keeps the ticks free of accumulated rounding errors.
    ticks.push(Number((i * step).toPrecision(12)))
    if (i * step >= max) return ticks
  }
}

export function LineChart({ title, epochs, series, format, domain }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    if (!box.current) return
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width))
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  const first = epochs[0] ?? 0
  const last = epochs.at(-1) ?? 1
  const all = series.flatMap(({ values }) => values.filter((value) => value !== null))
  const ticks = domain
    ? niceTicks(...domain)
    : niceTicks(
        all.reduce((a, b) => Math.min(a, b), Infinity),
        all.reduce((a, b) => Math.max(a, b), -Infinity),
      )
  const low = ticks[0] ?? 0
  const high = ticks.at(-1) ?? 1
  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 1)
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom
  const x = (epoch: number) =>
    MARGIN.left + (last === first ? 0.5 : (epoch - first) / (last - first)) * plotWidth
  const y = (value: number) => MARGIN.top + (1 - (value - low) / (high - low)) * plotHeight

  const path = (values: Series['values']) =>
    values
      .map((value, i) => (value === null ? '' : `${x(epochs[i]!).toFixed(1)},${y(value).toFixed(1)}`))
      .filter(Boolean)
      .join('L')

  const index = active === null ? null : Math.min(active, epochs.length - 1)
  const shown = index ?? epochs.length - 1
  const xTicks = niceTicks(first, last, Math.max(2, Math.floor(plotWidth / 60))).filter(
    (tick) => Number.isInteger(tick) && tick >= first && tick <= last,
  )

  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="w-full">
          <span className="font-semibold">{title}</span>{' '}
          <span className="text-sm text-ash tabular-nums">эпоха {epochs[shown]}</span>
        </span>
        {series.map(({ name, color, values }) => (
          <span key={name} className="flex items-center gap-2 text-sm">
            <span className="h-0.5 w-4" style={{ backgroundColor: color }} />
            <span className="text-ash">{name}</span>
            <span className="tabular-nums">
              {values[shown] == null ? '—' : format(values[shown])}
            </span>
          </span>
        ))}
      </figcaption>
      <div ref={box}>
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          tabIndex={0}
          aria-label={`${title}. Стрелки влево и вправо выбирают эпоху, все значения есть в таблице ниже.`}
          className="block touch-pan-y"
          onPointerMove={(event) => {
            const left = event.currentTarget.getBoundingClientRect().left
            const epoch =
              first + ((event.clientX - left - MARGIN.left) / plotWidth) * (last - first)
            // Epochs follow each other without gaps.
            setActive(Math.max(0, Math.min(epochs.length - 1, Math.round(epoch - first))))
          }}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
            if (!step) return
            event.preventDefault()
            setActive(Math.max(0, Math.min(epochs.length - 1, shown + step)))
          }}
        >
          <g className="fill-ash text-xs tabular-nums">
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={MARGIN.left}
                  x2={width - MARGIN.right}
                  y1={y(tick)}
                  y2={y(tick)}
                  className="stroke-seam/50"
                />
                <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
                  {format(tick)}
                </text>
              </g>
            ))}
            {xTicks.map((tick) => (
              <text key={tick} x={x(tick)} y={HEIGHT - 6} textAnchor="middle">
                {tick}
              </text>
            ))}
          </g>
          {index !== null && (
            <line
              x1={x(epochs[index]!)}
              x2={x(epochs[index]!)}
              y1={MARGIN.top}
              y2={HEIGHT - MARGIN.bottom}
              className="stroke-ash"
            />
          )}
          {series.map(({ name, color, values }) => (
            <g key={name}>
              <path
                d={`M${path(values)}`}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeLinejoin="round"
              />
              {(index !== null || epochs.length === 1) && values[shown] != null && (
                <circle
                  cx={x(epochs[shown]!)}
                  cy={y(values[shown])}
                  r={4}
                  fill={color}
                  strokeWidth={2}
                  className="stroke-graphite"
                />
              )}
            </g>
          ))}
        </svg>
      </div>
    </figure>
  )
}
