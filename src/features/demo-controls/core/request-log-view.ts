import type { RequestLogEntry } from '@/mocks/control/request-log'

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const FRAME = /^\/assets\/[^/]+\/(.+)$/

/** A path short enough for the log's narrow column; the full one goes in a title. */
export function shortUrl(url: string): string {
  const frame = FRAME.exec(url)
  if (frame) return frame[1]
  const [path, query] = url.split('?')
  const shortPath = path.replace(UUID, (id) => `${id.slice(0, 8)}…`)
  return query === undefined ? shortPath : `${shortPath}?…`
}

export function statusLabel(status: RequestLogEntry['status']): string {
  return status === 'network-error' ? 'Network error' : String(status)
}

export function statusTone(status: RequestLogEntry['status']): 'success' | 'neutral' | 'error' {
  if (status === 'network-error' || status >= 400) return 'error'
  return status < 300 ? 'success' : 'neutral'
}
