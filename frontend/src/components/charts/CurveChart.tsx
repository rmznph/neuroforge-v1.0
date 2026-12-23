import { useState } from 'react'
import { formatPercent } from '../../utils/format'
import { Axes, HEIGHT, MARGIN, nearest, niceTicks, scales, useWidth } from './axes'

type Point = readonly [x: number, y: number]
type Props = {
  title: string
  /** Shares from 0 to 1, x grows. */
  points: Point[]
  xName: string
  yName: string
  /** Ends of the line that guessing at random would give. */
  baseline: [Point, Point]
  hint: string
}

const TICKS = niceTicks(0, 1)

/** A curve of two shares, such as ROC. */
export function CurveChart({ title, points, xName, yName, baseline, hint }: Props) {
  const [box, width] = useWidth()
  const [active, setActive] = useState<number | null>(null)
  const { x, y, valueAt } = scales(width, [0, 1], [0, 1])
  const line = (items: readonly Point[]) =>
    `M${items.map(([a, b]) => `${x(a).toFixed(1)},${y(b).toFixed(1)}`).join('L')}`
  const index = active === null ? null : Math.min(active, points.length - 1)
  const current = index === null ? null : points[index]

  return (
    <figure className="min-w-0">
      <figcaption className="mb-2">
        <span className="font-semibold">{title}</span>
        <span className="block min-h-10 text-sm text-ash tabular-nums">
          {current ? (
            <>
              {yName}: {formatPercent(current[1])}
              <br />
              {xName}: {formatPercent(current[0])}
            </>
          ) : (
            hint
          )}
        </span>
      </figcaption>
      <div ref={box}>
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          tabIndex={0}
          aria-label={`${title}. Стрелки влево и вправо выбирают точку.`}
          className="block touch-pan-y"
          onPointerMove={(event) =>
            setActive(
              nearest(
                points.map(([value]) => value),
                valueAt(event),
              ),
            )
          }
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
            if (!step) return
            event.preventDefault()
            setActive(Math.max(0, Math.min(points.length - 1, (index ?? 0) + step)))
          }}
        >
          <Axes
            {...{ width, xTicks: TICKS, yTicks: TICKS, x, y }}
            formatX={formatPercent}
            formatY={formatPercent}
          />
          <path d={line(baseline)} className="stroke-ash" strokeDasharray="4 4" />
          <path
            d={line(points)}
            fill="none"
            className="stroke-steel"
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {current && (
            <circle
              cx={x(current[0])}
              cy={y(current[1])}
              r={4}
              className="fill-steel stroke-graphite"
              strokeWidth={2}
            />
          )}
        </svg>
      </div>
      <p className="text-sm text-ash" style={{ paddingLeft: MARGIN.left }}>
        По горизонтали {xName.toLowerCase()}, по вертикали {yName.toLowerCase()}
      </p>
    </figure>
  )
}
