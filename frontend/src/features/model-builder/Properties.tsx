import { Button } from '../../components/ui/Button'
import { NumberField } from '../../components/ui/NumberField'
import type { Analysis } from '../../types/model'
import { formatCount } from '../../utils/format'
import { BLOCKS, readSetting, writeSetting, type Block } from './blocks'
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
  const { title, description, settings } = BLOCKS[block.type]
  const summary = analysis?.nodes[node.id]
  const issues = analysis?.issues.filter(({ node_id }) => node_id === node.id) ?? []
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
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-ash">{description}</p>
      </div>
      {issues.map(({ message, severity }) => (
        <p
          key={message}
          className={`text-sm ${severity === 'error' ? 'text-alarm' : 'text-straw'}`}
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
        <Button variant="secondary" onClick={actions.onMoveUp} disabled={!actions.onMoveUp}>
          Выше
        </Button>
        <Button variant="secondary" onClick={actions.onMoveDown} disabled={!actions.onMoveDown}>
          Ниже
        </Button>
        <Button variant="secondary" onClick={actions.onDuplicate}>
          Копировать
        </Button>
        <Button variant="danger" onClick={actions.onRemove}>
          Удалить
        </Button>
      </div>
    </div>
  )
}
