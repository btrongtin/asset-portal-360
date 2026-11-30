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
  onDismiss: () => void
}

function requestFailure(action: string, error: Error): string {
  return error instanceof NetworkError
    ? `Couldn't ${action}. Check your connection and try again.`
    : `Couldn't ${action} (server error). Try again.`
}

/**
 * What assistive tech hears about the export: changes of state, not every new count (the
 * progress bar carries the count). Render it always, even with no export, so the live
 * region exists before its first message and that message is announced.
 */
export function ExportStatusAnnouncer({ view }: { view: TrayView | null }) {
  let text = ''
  if (view?.kind === 'packaging') text = ['Preparing images.', view.note].filter(Boolean).join(' ')
  else if (view) text = view.text
  return (
    <p role="status" className="sr-only">
      {text}
    </p>
  )
}

/**
 * Non-blocking progress for the active export: a card in the bottom right on
 * desktop, a bar along the bottom on phones. Shows only what the API reported.
 */
export function ExportTray(props: ExportTrayProps) {
  const { view, onDismiss } = props
  const isError = view.kind === 'failed' || view.kind === 'gone'
  const requestError = props.cancelError
    ? requestFailure('cancel the export', props.cancelError)
    : props.retryPackagingError
      ? requestFailure('start a new export', props.retryPackagingError)
      : null

  return (
    <section
      aria-label="Export progress"
      className="sticky bottom-0 z-(--z-sticky) flex flex-col gap-3 border-t bg-card px-(--gutter) pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:fixed md:right-6 md:bottom-6 md:w-88 md:rounded-card md:border md:p-4 md:shadow-stock-lift"
    >
      <div className="flex min-h-10 items-center gap-3">
        <div aria-hidden="true" className="min-w-0 flex-1">
          <p className={cn('tabular-nums', isError ? 'text-error' : 'text-ink')}>{view.text}</p>
          {view.kind === 'packaging' && view.note && <p className="text-sm text-ink-3">{view.note}</p>}
        </div>
        {view.kind !== 'packaging' && (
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
      {view.kind === 'packaging' && (
        <div className="flex items-center gap-3">
          <Progress value={view.progress} aria-label="Packaging" aria-valuetext={view.text} className="flex-1" />
          <Button variant="outline" onClick={props.onCancel} disabled={props.cancelling}>
            Cancel
          </Button>
        </div>
      )}
      {view.kind === 'failed' && (
        <Button className="self-start" onClick={props.onRetryPackaging} disabled={props.retryingPackaging}>
          Retry
        </Button>
      )}
      {view.kind === 'timed-out' && (
        <Button className="self-start" onClick={props.onRetryPolling}>
          Retry
        </Button>
      )}
      {view.kind === 'ready' && (
        // Download starts in M5 (streamed with real byte progress).
        <Button className="self-start">{view.downloadLabel}</Button>
      )}
    </section>
  )
}
