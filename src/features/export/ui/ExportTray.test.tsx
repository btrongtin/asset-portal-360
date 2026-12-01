// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { TrayView } from '../core/tray-view'
import { ExportTray } from './ExportTray'

afterEach(cleanup)

function renderTray(view: TrayView) {
  const handlers = {
    onCancel: vi.fn(),
    onRetryPackaging: vi.fn(),
    onRetryPolling: vi.fn(),
    onDownload: vi.fn(),
    onResumeDownload: vi.fn(),
    onDismiss: vi.fn(),
  }
  render(
    <ExportTray
      view={view}
      cancelling={false}
      cancelError={null}
      retryingPackaging={false}
      retryPackagingError={null}
      {...handlers}
    />,
  )
  return handlers
}

test('a timed-out export can be retried or cancelled on the server', () => {
  const handlers = renderTray({ kind: 'timed-out', text: 'Export is taking longer than expected.' })
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(handlers.onRetryPolling).toHaveBeenCalledOnce()
  expect(handlers.onCancel).toHaveBeenCalledOnce()
})

test('a paused download offers Resume download and Cancel, and no Close', () => {
  const handlers = renderTray({ kind: 'paused', text: 'Download paused at 63%.', progress: 63 })
  fireEvent.click(screen.getByRole('button', { name: 'Resume download' }))
  expect(handlers.onResumeDownload).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
  expect(screen.getByRole('progressbar', { name: 'Downloading' }).getAttribute('aria-valuetext')).toBe('Download paused at 63%.')
})

test('a ready export starts the download', () => {
  const handlers = renderTray({ kind: 'ready', text: 'Your images are ready.', downloadLabel: 'Download (11.6 MB)' })
  fireEvent.click(screen.getByRole('button', { name: 'Download (11.6 MB)' }))
  expect(handlers.onDownload).toHaveBeenCalledOnce()
})

test('a Cancel that did not reach the server can be sent again', () => {
  const handlers = renderTray({ kind: 'cancel-failed', text: 'Download stopped. The export is still on the server.' })
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(handlers.onCancel).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy()
})
