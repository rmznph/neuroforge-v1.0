import { useTip } from '../../components/help/useTip'
import { BlockIcon } from '../network/BlockIcon'
import { BLOCKS, GROUPS, type BlockType } from './blocks'

type Props = { onAdd: (type: BlockType) => void }

function PaletteButton({ type, onAdd }: Props & { type: BlockType }) {
  const { title, description, color } = BLOCKS[type]
  const { trigger, tip } = useTip(description, 'right')
  return (
    <>
      <button
        type="button"
        {...trigger}
        onClick={() => onAdd(type)}
        className="press flex shrink-0 items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-1.5 text-left hover:border-seam hover:bg-raise/60 max-lg:border-seam"
      >
        <span style={{ color }}>
          <BlockIcon type={type} />
        </span>
        {title}
      </button>
      {tip}
    </>
  )
}

/** The library of blocks. */
export function Palette({ onAdd }: Props) {
  return (
    <section aria-label="Блоки" className="p-3 max-lg:flex max-lg:gap-6 max-lg:overflow-x-auto lg:space-y-5">
      {GROUPS.map(({ title, types }) => (
        <div key={title}>
          <h2 className="mb-1.5 px-2.5 text-sm text-ash max-lg:px-0">{title}</h2>
          <div className="flex gap-1.5 lg:flex-col lg:gap-0.5">
            {types.map((type) => (
              <PaletteButton key={type} type={type} onAdd={onAdd} />
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}
