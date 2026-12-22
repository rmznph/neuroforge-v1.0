/** A small network whose layers are coloured like steel at rising temperature. */
const LAYERS = [
  { size: 4, color: 'var(--color-straw)' },
  { size: 6, color: 'var(--color-bronze)' },
  { size: 5, color: 'var(--color-violet)' },
  { size: 3, color: 'var(--color-steel)' },
]

const nodes = LAYERS.map(({ size, color }, layer) =>
  Array.from({ length: size }, (_, index) => ({
    x: 60 + layer * 160,
    y: 300 + (index - (size - 1) / 2) * 90,
    color,
  })),
)

export function NetworkDrawing() {
  return (
    <svg viewBox="0 0 600 600" aria-hidden="true" className="w-full max-w-2xl">
      {nodes.slice(1).flatMap((layer, previous) =>
        layer.flatMap((to, j) =>
          (nodes[previous] ?? []).map((from, i) => (
            <line
              key={`${previous}-${i}-${j}`}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={from.color}
              // Uneven widths stand for weights of different size.
              strokeWidth={0.6 + ((i * 7 + j * 5 + previous * 3) % 5) * 0.7}
              strokeOpacity={0.45}
            />
          )),
        ),
      )}
      {nodes.flat().map((node) => (
        <circle key={`${node.x}-${node.y}`} cx={node.x} cy={node.y} r={17} fill={node.color} />
      ))}
    </svg>
  )
}
