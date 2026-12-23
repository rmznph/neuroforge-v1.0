import { BLOCKS, GROUPS, type BlockType } from './blocks'

/** The library of blocks. */
export function Palette({ onAdd }: { onAdd: (type: BlockType) => void }) {
  return (
    <section aria-label="Блоки" className="space-y-5 p-4">
      {GROUPS.map(({ title, types }) => (
        <div key={title}>
          <h2 className="mb-2 text-sm text-ash">{title}</h2>
          <div className="flex flex-wrap gap-1.5 lg:flex-col">
            {types.map((type) => (
              <button
                key={type}
                type="button"
                title={BLOCKS[type].description}
                onClick={() => onAdd(type)}
                className="flex items-center gap-2.5 rounded-md border border-seam px-3 py-1.5 text-left hover:bg-plate"
              >
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: BLOCKS[type].color }}
                />
                {BLOCKS[type].title}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}
