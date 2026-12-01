import { cn } from 'cn'
import { XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { NetworkError } from '@/shared/api/http'
import type { TrayView } from '../core/tray-view'

interface ExportTrayProps {
  view: TrayView
  onCancel: () => void
  cancelling: boolean
  cancelError: Error | null
  onRetryPackaging: () => void
  retryingPackaging: boolean
  retryPackagingError: Error | null
  onRetryPolling: () => void
  onDownload: () => void
  onResumeDownload: () => void
  onDismiss: () => void
}

function requestFailure(action: string, error: Error): string {
  return error instanceof NetworkError
    ? `Couldn't ${action}. Check your connection and try again.`
    : `Couldn't ${action} (server error). Try again.`
}

/** What a screen reader hears for a view: its state, never each new count (the progress bar carries that). */
function announcement(view: TrayView | null): string {
  if (!view) return ''
  if (view.kind === 'packaging') return ['Preparing images.', view.note].filter(Boolean).join(' ')
  if (view.kind === 'downloading') {
    const state = view.status === 'transferring' ? 'Downloading.' : view.text
    return [state, view.note].filter(Boolean).join(' ')
  }
  return view.text
}

/**
 * What assistive tech hears about the export: changes of state, not every new count. Render
 * it always, even with no export, so the live region exists before its first message and
 * that message is announced.
 */
export function ExportStatusAnnouncer({ view }: { view: TrayView | null }) {
  return (
    <p role="status" className="sr-only">
      {announcement(view)}
    </p>
  )
}

const CLOSABLE: readonly TrayView['kind'][] = [
  'downloaded',
  'download-failed',
  'failed',
  'cancelled',
  'cancel-failed',
  'timed-out',
  'gone',
  'ready',
]
const ERRORS: readonly TrayView['kind'][] = ['failed', 'gone', 'download-failed', 'cancel-failed']

/**
 * Non-blocking progress for the active export: a card in the bottom right on
 * desktop, a bar along the bottom on phones. Shows only what the API reported
 * and the bytes the download really received.
 */
export function ExportTray(props: ExportTrayProps) {
  const { view, onDismiss } = props
  const requestError = props.cancelError
    ? requestFailure('cancel the export', props.cancelError)
    : props.retryPackagingError
      ? requestFailure('start a new export', props.retryPackagingError)
      : null
  const secondary = view.kind === 'packaging' ? [view.note] : view.kind === 'downloading' ? [view.detail, view.note] : []
  const progress =
    view.kind === 'packaging'
      ? { value: view.progress, label: 'Packaging' }
      : view.kind === 'downloading' || view.kind === 'paused'
        ? { value: view.progress, label: 'Downloading' }
        : null

  return (
    <section
      aria-label="Export progress"
      className="sticky bottom-0 z-(--z-sticky) flex flex-col gap-3 border-t bg-card px-(--gutter) pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:fixed md:right-6 md:bottom-6 md:w-88 md:rounded-card md:border md:p-4 md:shadow-stock-lift"
    >
      <div className="flex min-h-10 items-center gap-3">
        <div aria-hidden="true" className="min-w-0 flex-1">
          <p className={cn('tabular-nums', ERRORS.includes(view.kind) ? 'text-error' : 'text-ink')}>
            {view.kind === 'downloaded' ? (
              // A file name wraps as a whole, never at its hyphens.
              <>
                Downloaded <span className="whitespace-nowrap">{view.fileName}</span>.
              </>
            ) : (
              view.text
            )}
          </p>
          {secondary.filter(Boolean).map((line) => (
            <p key={line} className="text-sm text-ink-3 tabular-nums">
              {line}
            </p>
          ))}
        </div>
        {CLOSABLE.includes(view.kind) && (
          <Button variant="ghost" size="icon" aria-label="Close" onClick={onDismiss}>
            <XIcon />
          </Button>
        )}
      </div>

      {requestError && (
        <p role="alert" className="text-sm text-error">
          {requestError}
        </p>
      )}
      {progress && (
        <div className="flex items-center gap-3">
          <Progress value={progress.value} aria-label={progress.label} aria-valuetext={view.text} className="flex-1" />
          {view.kind !== 'paused' && (
            <Button variant="outline" onClick={props.onCancel} disabled={props.cancelling}>
              Cancel
            </Button>
          )}
        </div>
      )}
      {view.kind === 'paused' && (
        <div className="flex flex-wrap gap-3">
          <Button onClick={props.onResumeDownload}>Resume download</Button>
          <Button variant="outline" onClick={props.onCancel} disabled={props.cancelling}>
            Cancel
          </Button>
        </div>
      )}
      {view.kind === 'cancel-failed' && (
        // The DELETE did not get through: the job may still run on the server, so offer it again.
        <Button variant="outline" className="self-start" onClick={props.onCancel} disabled={props.cancelling}>
          Cancel
        </Button>
      )}
      {view.kind === 'failed' && (
        <Button className="self-start" onClick={props.onRetryPackaging} disabled={props.retryingPackaging}>
          Retry
        </Button>
      )}
      {view.kind === 'timed-out' && (
        // The job may still be running on the server: Cancel stops it there too.
        <div className="flex flex-wrap gap-3">
          <Button onClick={props.onRetryPolling}>Retry</Button>
          <Button variant="outline" onClick={props.onCancel} disabled={props.cancelling}>
            Cancel
          </Button>
        </div>
      )}
      {view.kind === 'ready' && (
        <Button className="self-start" onClick={props.onDownload}>
          {view.downloadLabel}
        </Button>
      )}
    </section>
  )
}
