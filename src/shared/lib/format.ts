const UNITS = ['KB', 'MB', 'GB'] as const

/** Decimal byte size for people: `950 B`, `15.2 MB`, `2 MB` (one decimal, a trailing .0 dropped). */
export function formatBytes(bytes: number): string {
  if (Math.round(bytes) < 1000) return `${Math.round(bytes)} B`
  let value = bytes
  let unit: (typeof UNITS)[number] = UNITS[0]
  for (const next of UNITS) {
    value /= 1000
    unit = next
    if (Math.round(value * 10) / 10 < 1000 || next === UNITS[UNITS.length - 1]) break
  }
  return `${Number(value.toFixed(1))} ${unit}`
}

/** Time left for people: `20 s`, `1 min 35 s`, `2 min`, `1 h 2 min`; never `0 s`. */
export function formatDuration(seconds: number): string {
  const total = Math.max(1, Math.round(seconds))
  if (total < 60) return `${total} s`
  if (total < 3600) {
    const s = total % 60
    return s === 0 ? `${Math.floor(total / 60)} min` : `${Math.floor(total / 60)} min ${s} s`
  }
  const m = Math.floor((total % 3600) / 60)
  return m === 0 ? `${Math.floor(total / 3600)} h` : `${Math.floor(total / 3600)} h ${m} min`
}

/** A 0–1 ratio as a whole percent, rounded down so it reads 100% only when done. */
export function formatPercent(ratio: number): string {
  return `${Math.floor(Math.min(1, Math.max(0, ratio)) * 100)}%`
}
