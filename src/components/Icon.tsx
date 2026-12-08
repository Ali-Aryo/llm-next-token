import type { ReactNode } from 'react'

/** A handful of inline icons (24 px grid, stroked with currentColor). Decorative only. */
export type IconName = 'bars' | 'sliders' | 'plus' | 'close' | 'play'

const PATHS: Record<IconName, ReactNode> = {
  // The logo motif: three probability bars, longest first.
  bars: (
    <>
      <path d="M5 7h14" />
      <path d="M5 12h9" opacity={0.75} />
      <path d="M5 17h4" opacity={0.5} />
    </>
  ),
  sliders: (
    <>
      <path d="M3 6h10M17 6h4M3 12h4M11 12h10M3 18h12M19 18h2" />
      <circle cx={15} cy={6} r={2} />
      <circle cx={9} cy={12} r={2} />
      <circle cx={17} cy={18} r={2} />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  play: <path d="M8 5.5v13l10-6.5z" fill="currentColor" />,
}

export function Icon({ name, className = 'icon' }: { name: IconName; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'bars' ? 2.5 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}
