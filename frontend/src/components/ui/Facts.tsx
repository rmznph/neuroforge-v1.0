export function Facts({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid gap-x-10 gap-y-1.5 text-sm sm:grid-cols-2">
      {items.map(([name, value]) => (
        <div key={name} className="flex justify-between gap-4 border-b border-seam/40 py-1">
          <dt className="text-ash">{name}</dt>
          <dd className="min-w-0 text-right tabular-nums wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
