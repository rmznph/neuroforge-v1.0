import { useState } from 'react'
import { Axes, extent, HEIGHT, MARGIN, nearest, niceTicks, scales, useWidth } from './axes'

export type Series = { name: string; color: string; values: (number | null)[]; dash?: string }

type Props = {
  title: string
  /** One per point, growing. */
  epochs: number[]
  series: Series[]
  format: (value: number) => string
  /** Fixed limits of the vertical axis. By default it fits the values. */
  domain?: [number, number]
}

export function LineChart({ title, epochs, series, format, domain }: Props) {
  const [box, width] = useWidth()
  const [active, setActive] = useState<number | null>(null)

  const first = epochs[0] ?? 0
  const last = epochs.at(-1) ?? 1
  const all = series.flatMap(({ values }) => values.filter((value) => value !== null))
  const ticks = niceTicks(...(domain ?? extent(all)))
  const { x, y, plotWidth, valueAt } = scales(width, [first, last], [ticks[0]!, ticks.at(-1)!])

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
        {series.map(({ name, color, values, dash }) => (
          <span key={name} className="flex items-center gap-2 text-sm">
            <svg width={20} height={2} aria-hidden>
              <path d="M0,1H20" stroke={color} strokeWidth={2} strokeDasharray={dash} />
            </svg>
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
          aria-label={`${title}. Стрелки влево и вправо выбирают эпоху.`}
          className="block touch-pan-y"
          onPointerMove={(event) => setActive(nearest(epochs, valueAt(event)))}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
            if (!step) return
            event.preventDefault()
            setActive(Math.max(0, Math.min(epochs.length - 1, shown + step)))
          }}
        >
          <Axes
            {...{ width, xTicks, yTicks: ticks, x, y }}
            formatX={String}
            formatY={format}
          />
          {index !== null && (
            <line
              x1={x(epochs[index]!)}
              x2={x(epochs[index]!)}
              y1={MARGIN.top}
              y2={HEIGHT - MARGIN.bottom}
              className="stroke-ash"
            />
          )}
          {series.map(({ name, color, values, dash }) => (
            <g key={name}>
              <path
                d={`M${path(values)}`}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeDasharray={dash}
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
