const UNITS = ['KB', 'MB', 'GB'] as const

/** Decimal byte size for people: `950 B`, `15.2 MB`, `2 MB` (one decimal, a trailing .0 dropped). */
export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`
  let value = bytes
  let unit: (typeof UNITS)[number] = UNITS[0]
  for (const next of UNITS) {
    value /= 1000
    unit = next
    if (Math.round(value * 10) / 10 < 1000 || next === UNITS[UNITS.length - 1]) break
  }
  return `${Number(value.toFixed(1))} ${unit}`
}
