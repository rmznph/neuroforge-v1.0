import { Term } from '../../components/help/Term'
import type { TermId } from '../../components/help/glossary'
import { Button } from '../../components/ui/Button'
import { NumberField } from '../../components/ui/NumberField'
import type { Analysis } from '../../types/model'
import { formatCount } from '../../utils/format'
import { BlockIcon } from '../network/BlockIcon'
import { BLOCKS, GROUPS, readSetting, writeSetting, type Block } from './blocks'
import type { BlockNode } from './graph'

type Props = {
  node: BlockNode
  analysis: Analysis | undefined
  onChange: (block: Block) => void
  onMoveUp: (() => void) | undefined
  onMoveDown: (() => void) | undefined
  onDuplicate: () => void
  onRemove: () => void
}

/** Settings of the selected block. */
export function Properties({ node, analysis, onChange, ...actions }: Props) {
  const { block } = node.data
  const { title, description, settings, color } = BLOCKS[block.type]
  const summary = analysis?.nodes[node.id]
  const issues = analysis?.issues.filter(({ node_id }) => node_id === node.id) ?? []
  const term: TermId = GROUPS[1]!.types.includes(block.type) ? 'activation' : 'neuron'
  const size = (value: number | null | undefined) => (value == null ? '—' : formatCount(value))
  const facts = [
    ['Чисел на входе', size(summary?.input_size)],
    ['Чисел на выходе', size(summary?.output_size)],
    ['Весов', size(summary?.weights)],
    ['Смещений', size(summary?.biases)],
    ['Всего параметров', size(summary?.parameters)],
  ] as const

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2.5 text-lg font-semibold">
          <span style={{ color }}>
            <BlockIcon type={block.type} />
          </span>
          {title}
          <Term id={term} />
        </h2>
        <p className="mt-1.5 text-sm text-ash">{description}</p>
      </div>
      {issues.map(({ message, severity }) => (
        <p
          key={message}
          className={`text-sm ${severity === 'error' ? 'text-alarm' : 'text-amber'}`}
        >
          {message}
        </p>
      ))}
      {settings.map((setting) => (
        <NumberField
          key={setting.key}
          setting={setting}
          value={readSetting(block, setting.key)}
          onChange={(value) => onChange(writeSetting(block, setting.key, value))}
        />
      ))}
      <dl className="space-y-1 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-ash">{label}</dt>
            <dd className="tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-2 gap-2">
        <Button size="small" variant="secondary" onClick={actions.onMoveUp} disabled={!actions.onMoveUp}>
          Раньше
        </Button>
        <Button size="small" variant="secondary" onClick={actions.onMoveDown} disabled={!actions.onMoveDown}>
          Позже
        </Button>
        <Button size="small" variant="secondary" onClick={actions.onDuplicate}>
          Копировать
        </Button>
        <Button size="small" variant="danger" onClick={actions.onRemove}>
          Удалить
        </Button>
      </div>
    </div>
  )
}
