/** Two inputs, one answer: the smallest network. */
export const Logo = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden className="shrink-0">
    <path d="M6 6l14 7" stroke="var(--color-teal)" strokeWidth={2.5} />
    <path d="M6 20l14-7" stroke="var(--color-amber)" strokeWidth={2.5} />
    <g fill="var(--color-ground)" strokeWidth={2.2}>
      <circle cx={6} cy={6} r={3.6} stroke="var(--color-teal)" />
      <circle cx={6} cy={20} r={3.6} stroke="var(--color-amber)" />
      <circle cx={20} cy={13} r={4} stroke="var(--color-chalk)" />
    </g>
  </svg>
)
