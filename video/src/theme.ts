/**
 * The app's light design tokens, for the overlays. Copied because tokens.css is written for
 * Tailwind's @theme and Remotion cannot import it; theme.test.ts fails if the two drift apart.
 */
export const COLORS = {
  paper: 'oklch(94.8% 0.015 94)',
  paper2: 'oklch(92.2% 0.018 92)',
  ink: 'oklch(23.8% 0.004 145)',
  ink2: 'oklch(31% 0.007 140)',
  ink3: 'oklch(45% 0.012 120)',
  rule: 'oklch(86% 0.02 90)',
  signal: 'oklch(69.4% 0.054 139)',
  board: 'oklch(54.3% 0.058 138)',
  boardType: 'oklch(99% 0.004 90)',
  cotton: 'oklch(97.7% 0.006 85)',
} as const

export const FONTS = {
  body: '"Geist Variable", ui-sans-serif, system-ui, sans-serif',
  figure: '"Geist Mono Variable", ui-monospace, monospace',
} as const
