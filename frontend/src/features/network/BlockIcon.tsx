import type { BlockType } from '../model-builder/blocks'

/** The shape of the function, or a picture of what the block does. */
const PATHS: Record<BlockType, string> = {
  input: 'M2 7h10M9 3l4 4-4 4',
  dense: 'M3 3l10 4M3 11l10-4M3 3l10 8M3 11l10-8',
  output: 'M4 7h10M4 3v8',
  relu: 'M2 11h6l6-9',
  leaky_relu: 'M2 12l6-2 6-8',
  gelu: 'M2 10.5c3 0 4.5 1.5 6 0S11 6 14 2',
  tanh: 'M2 12c5 0 5-1 6-5s1-5 6-5',
  sigmoid: 'M2 11.5c6 0 6-9 12-9',
  softmax: 'M3 12V9M8 12V2M13 12V7',
  dropout: 'M3 3l10 8M3 11l10-8',
  batch_norm: 'M2 12c4 0 4-10 6-10s2 10 6 10',
  flatten: 'M2 4h4v6H2zM8 7h6',
}

export const BlockIcon = ({ type }: { type: BlockType }) => (
  <svg width={16} height={14} aria-hidden className="shrink-0">
    <path
      d={PATHS[type]}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)
