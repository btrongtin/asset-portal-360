import { Badge } from '@/components/ui/badge'
import type { RequestLog as Log } from '@/mocks/control/request-log'
import { useStore } from '@/shared/hooks/use-store'
import { formatBytes } from '@/shared/lib/format'
import { shortUrl, statusLabel, statusTone } from '../core/request-log-view'

const HEADS = ['Method', 'URL', 'Status', 'Range', 'If-Range', 'Bytes'] as const

/** What the mock server answered, newest first: mock requests do not show in DevTools. */
export function RequestLog({ log }: { log: Log }) {
  const entries = useStore(log.entries)

  if (entries.length === 0) return <p className="text-sm text-ink-3">No requests yet.</p>
  return (
    <div className="max-h-64 overflow-auto rounded-input border border-rule">
      {/* One line per request; the table scrolls sideways in a narrow panel. */}
      <table aria-label="Request log" className="w-full text-left text-xs whitespace-nowrap tabular-nums">
        <thead className="sticky top-0 bg-paper-2 text-ink-3">
          <tr>
            {HEADS.map((head) => (
              <th key={head} scope="col" className="px-2 py-1.5 font-medium">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id} className="border-t border-rule align-top">
              <td className="px-2 py-1.5">{entry.method}</td>
              <td className="px-2 py-1.5" title={entry.url}>
                {shortUrl(entry.url)}
              </td>
              <td className="px-2 py-1.5">
                <Badge tone={statusTone(entry.status)}>{statusLabel(entry.status)}</Badge>
              </td>
              <td className="px-2 py-1.5">{entry.range ?? ''}</td>
              <td className="max-w-32 truncate px-2 py-1.5" title={entry.ifRange ?? undefined}>
                {entry.ifRange ?? ''}
              </td>
              <td className="px-2 py-1.5 text-right">{formatBytes(entry.bytes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
