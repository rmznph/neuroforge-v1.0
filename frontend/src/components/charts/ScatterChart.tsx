import { useState } from 'react'
import { formatNumber } from '../../utils/format'
import { Axes, extent, HEIGHT, MARGIN, niceTicks, scales, useWidth } from './axes'

type Props = { title: string; points: (readonly [actual: number, predicted: number])[] }

/** Predictions against the true values. Exact ones lie on the diagonal. */
export function ScatterChart({ title, points }: Props) {
  const [box, width] = useWidth()
  const [active, setActive] = useState<number | null>(null)
  const ticks = niceTicks(...extent(points.flat()))
  const range = [ticks[0]!, ticks.at(-1)!]
  const { x, y } = scales(width, range, range)
  const current = active === null ? undefined : points[active]

  return (
    <figure className="min-w-0">
      <figcaption className="mb-2">
        <span className="font-semibold">{title}</span>
        <span className="block min-h-10 text-sm text-ash tabular-nums">
          {current
            ? `На самом деле ${formatNumber(current[0])}, сеть ответила ${formatNumber(current[1])}`
            : 'Чем ближе точки к пунктиру, тем точнее ответы.'}
        </span>
      </figcaption>
      <div ref={box}>
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`${title}. Точек: ${points.length}.`}
          className="block touch-pan-y"
          onPointerMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            const [left, top] = [event.clientX - box.left, event.clientY - box.top]
            const distances = points.map(([a, b]) => Math.hypot(x(a) - left, y(b) - top))
            const closest = Math.min(...distances)
            setActive(closest < 24 ? distances.indexOf(closest) : null)
          }}
          onPointerLeave={() => setActive(null)}
        >
          <Axes
            {...{ width, yTicks: ticks, x, y }}
            // Long numbers would overlap on a narrow screen.
            xTicks={width < 420 ? ticks.filter((_, i) => i % 2 === 0) : ticks}
            formatX={formatNumber}
            formatY={formatNumber}
          />
          <line
            x1={x(range[0]!)}
            y1={y(range[0]!)}
            x2={x(range[1]!)}
            y2={y(range[1]!)}
            className="stroke-ash"
            strokeDasharray="4 4"
          />
          {points.map(([a, b], i) => (
            <circle key={i} cx={x(a)} cy={y(b)} r={4} className="fill-steel/60" />
          ))}
          {current && (
            <circle
              cx={x(current[0])}
              cy={y(current[1])}
              r={5}
              className="fill-chalk stroke-graphite"
              strokeWidth={2}
            />
          )}
        </svg>
      </div>
      <p className="text-sm text-ash" style={{ paddingLeft: MARGIN.left }}>
        По горизонтали правильное значение, по вертикали ответ сети
      </p>
    </figure>
  )
}
