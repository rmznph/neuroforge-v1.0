import { useState } from 'react'
import { formatNumber, formatRows } from '../../utils/format'

type Props = {
  label: string
  counts: number[]
  /** One more than counts. */
  edges: number[]
}

export function Histogram({ label, counts, edges }: Props) {
  const [active, setActive] = useState<number | null>(null)
  const highest = Math.max(1, ...counts)
  return (
    <figure onPointerLeave={() => setActive(null)}>
      <div role="img" aria-label={label} className="flex h-40 border-b border-seam">
        {counts.map((count, index) => (
          <div
            key={index}
            onPointerEnter={() => setActive(index)}
            onPointerDown={() => setActive(index)}
            className="flex flex-1 items-end px-px"
          >
            <div
              className={`w-full rounded-t ${active === index ? 'bg-chalk' : 'bg-steel'}`}
              style={{ height: count ? `max(2px, ${(count / highest) * 100}%)` : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-sm text-ash tabular-nums">
        <span>{formatNumber(edges[0] ?? null)}</span>
        <span>{formatNumber(edges.at(-1) ?? null)}</span>
      </div>
      <figcaption className="mt-2 min-h-5 text-sm text-ash">
        {active === null
          ? `Самый высокий столбик: ${formatRows(highest)}`
          : `от ${formatNumber(edges[active] ?? null)} до ${formatNumber(edges[active + 1] ?? null)}: ${formatRows(counts[active] ?? 0)}`}
      </figcaption>
    </figure>
  )
}
