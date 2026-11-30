/** Why a resume could not continue where it stopped. */
export type RestartReason = 'range-not-supported' | 'file-changed'

export interface ContentRange {
  start: number
  end: number
  total: number
}

/** `bytes start-end/total`, or null for anything else (incl. the unsatisfied form `bytes *\/total`). */
export function parseContentRange(header: string | null): ContentRange | null {
  const match = header === null ? null : /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header.trim())
  if (!match) return null
  const [start, end, total] = match.slice(1).map(Number)
  return start <= end && end < total ? { start, end, total } : null
}

/** Ask for the bytes from `from` on, but only if the file is still the version `etag` names. */
export function resumeHeaders(from: number, etag: string): Record<string, string> {
  return { Range: `bytes=${from}-`, 'If-Range': etag }
}

export type ResumeDecision = { kind: 'append' } | { kind: 'restart'; reason: RestartReason }

/**
 * Appending is safe only for a 206 of the same version that starts exactly at
 * the first missing byte; anything else means starting over (demo-scope §2).
 */
export function classifyResumeResponse(
  res: { status: number; contentRange: string | null; etag: string | null },
  expected: { from: number; etag: string },
): ResumeDecision {
  const changed = res.etag !== null && res.etag !== expected.etag
  if (changed) return { kind: 'restart', reason: 'file-changed' }
  if (res.status === 206 && parseContentRange(res.contentRange)?.start === expected.from) return { kind: 'append' }
  return { kind: 'restart', reason: 'range-not-supported' }
}
