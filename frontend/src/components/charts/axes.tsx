import { useEffect, useRef, useState } from 'react'

export const HEIGHT = 240
export const MARGIN = { top: 10, right: 22, bottom: 26, left: 58 }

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

/** Smallest and largest of many values. Spreading them into Math.min may overflow the stack. */
export const extent = (values: number[]): [number, number] => [
  values.reduce((a, b) => Math.min(a, b), Infinity),
  values.reduce((a, b) => Math.max(a, b), -Infinity),
]

/** Width of the element the returned ref is attached to. */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  useEffect(() => {
    if (!ref.current) return
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width))
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

/** Functions that turn values into positions inside the margins. */
export function scales(width: number, [left, right]: number[], [low, high]: number[]) {
  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 1)
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom
  const spanX = right! - left!
  return {
    plotWidth,
    x: (value: number) => MARGIN.left + (spanX ? (value - left!) / spanX : 0.5) * plotWidth,
    y: (value: number) => MARGIN.top + (1 - (value - low!) / (high! - low!)) * plotHeight,
    /** The value under a pointer. */
    valueAt: (event: React.PointerEvent<SVGElement>) => {
      const offset = event.clientX - event.currentTarget.getBoundingClientRect().left
      return left! + ((offset - MARGIN.left) / plotWidth) * spanX
    },
  }
}

type AxesProps = {
  width: number
  xTicks: number[]
  yTicks: number[]
  x: (value: number) => number
  y: (value: number) => number
  formatX: (value: number) => string
  formatY: (value: number) => string
}

export function Axes({ width, xTicks, yTicks, x, y, formatX, formatY }: AxesProps) {
  return (
    <g className="fill-ash text-xs tabular-nums">
      {yTicks.map((tick) => (
        <g key={tick}>
          <line
            x1={MARGIN.left}
            x2={width - MARGIN.right}
            y1={y(tick)}
            y2={y(tick)}
            className="stroke-seam/50"
          />
          <text x={MARGIN.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
            {formatY(tick)}
          </text>
        </g>
      ))}
      {xTicks.map((tick) => (
        <text key={tick} x={x(tick)} y={HEIGHT - 6} textAnchor="middle">
          {formatX(tick)}
        </text>
      ))}
    </g>
  )
}

/** Index of the value closest to the target in a growing list. */
export function nearest(values: number[], target: number): number {
  let best = 0
  for (let i = 1; i < values.length; i += 1) {
    if (Math.abs(values[i]! - target) < Math.abs(values[best]! - target)) best = i
  }
  return best
}
