import { CircleAlert, TriangleAlert } from 'lucide-react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { createContext, useContext } from 'react'
import type { Analysis } from '../../types/model'
import { formatCount } from '../../utils/format'
import { BlockIcon } from '../network/BlockIcon'
import { BLOCKS, readSetting, type Block } from './blocks'
import type { BlockNode } from './graph'

export const AnalysisContext = createContext<Analysis | undefined>(undefined)

function subtitle(block: Block): string {
  const [setting] = BLOCKS[block.type].settings
  return setting ? String(readSetting(block, setting.key)).replace('.', ',') : ''
}

function sizes(summary: Analysis['nodes'][string] | undefined): string {
  if (!summary) return 'Считаем…'
  const { input_size, output_size, parameters } = summary
  if (input_size === null || output_size === null) return 'Не соединён'
  const change = `${formatCount(input_size)} → ${formatCount(output_size)}`
  return parameters ? `${change}, параметров: ${formatCount(parameters)}` : change
}

const handleClass = '!size-3.5 !border-2 !border-ink !bg-chalk'

/** A block on the canvas. */
export function BlockCard({ id, data: { block }, selected }: NodeProps<BlockNode>) {
  const analysis = useContext(AnalysisContext)
  const summary = analysis?.nodes[id]
  const severities = analysis?.issues.filter(({ node_id }) => node_id === id) ?? []
  const hasError = severities.some(({ severity }) => severity === 'error')
  const { title, color } = BLOCKS[block.type]

  let border = 'border-seam'
  if (hasError) border = 'border-alarm'
  if (selected) border = 'border-chalk'

  return (
    <div className={`w-52 rounded-xl border-2 bg-plate px-3.5 py-2.5 ${border}`}>
      {block.type !== 'input' && (
        <Handle type="target" position={Position.Top} className={handleClass} />
      )}
      <div className="flex items-center gap-2.5">
        <span style={{ color }}>
          <BlockIcon type={block.type} />
        </span>
        <span className="font-semibold">{title}</span>
        <span className="text-ash tabular-nums">{subtitle(block)}</span>
        {severities.length > 0 && (
          <span
            role="img"
            aria-label={hasError ? 'Ошибка' : 'Предупреждение'}
            className={`ml-auto font-bold ${hasError ? 'text-alarm' : 'text-amber'}`}
          >
            {hasError ? <CircleAlert size={16} /> : <TriangleAlert size={16} />}
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-ash tabular-nums">
        {block.type === 'input' ? 'Начало сети' : sizes(summary)}
      </p>
      {block.type !== 'output' && (
        <Handle type="source" position={Position.Bottom} className={handleClass} />
      )}
    </div>
  )
}
