// @vitest-environment jsdom
import { onlineManager } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Providers } from '@/app/providers'
import { createQueryClient } from '@/app/query-client'
import type { DemoControl } from '@/mocks/control/demo-control'
import type { RequestLog } from '@/mocks/control/request-log'
import { createHandlers } from '@/mocks/handlers'
import { createMockNetwork, type MockNetwork } from '@/mocks/network'
import { createTestContext, manifestSizedAssetSource } from '@/mocks/server/test-context'
import { browserStorage } from '@/shared/lib/storage'
import { createExport } from '../api/exports-api'
import { saveActiveExport } from '../core/export-storage'
import { useActiveExport } from './use-active-export'

const request = { productId: 'wrenmoor-sofa', variantIds: ['stone'], preset: 'web-800' as const }

let network: MockNetwork
let log: RequestLog
let control: DemoControl
let now: number

beforeEach(async () => {
  localStorage.clear()
  now = 1_000_000
  const ctx = createTestContext({ now: () => now, assets: manifestSizedAssetSource })
  control = ctx.control
  ctx.control.settings.set((s) => ({ ...s, packagingSpeed: 'slow' }))
  log = ctx.log
  network = createMockNetwork(createHandlers(ctx))
  await network.enable()
})

afterEach(async () => {
  act(() => onlineManager.setOnline(true))
  cleanup()
  await network.disable()
})

function wrapper({ children }: { children: ReactNode }) {
  return <Providers client={createQueryClient()}>{children}</Providers>
}

test('Cancel reaches the server even when the browser reports offline', async () => {
  const { exportId } = await createExport(request, 'key-1')
  saveActiveExport(browserStorage(), { exportId, request, downloading: false })
  const { result } = renderHook(() => useActiveExport(), { wrapper })
  await waitFor(() => expect(result.current.view?.kind).toBe('packaging'))

  act(() => onlineManager.setOnline(false))
  act(() => result.current.cancel())

  await waitFor(() => expect(log.entries.get()[0]).toMatchObject({ method: 'DELETE', status: 204 }))
  await waitFor(() => expect(result.current.cancelling).toBe(false))
})

test('Export images stays locked while the download runs, and unlocks once it is saved', async () => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const { exportId } = await createExport(request, 'key-2')
  saveActiveExport(browserStorage(), { exportId, request, downloading: false })
  now += 10 * 60_000
  const { result } = renderHook(() => useActiveExport(), { wrapper })
  await waitFor(() => expect(result.current.view?.kind).toBe('ready'))
  expect(result.current.busy).toBe(false)

  act(() => result.current.startDownload())
  expect(result.current.busy).toBe(true)
  await waitFor(() => expect(result.current.view?.kind).toBe('downloaded'))
  expect(result.current.busy).toBe(false)
  vi.restoreAllMocks()
})

test('Cancel while the connection is lost does not claim the export is cancelled, and can be sent again', async () => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} }))
  control.settings.set((s) => ({ ...s, downloadSpeed: 'slow' }))
  const { exportId } = await createExport({ ...request, variantIds: ['stone', 'fjord'] }, 'key-3')
  saveActiveExport(browserStorage(), { exportId, request, downloading: false })
  now += 10 * 60_000
  const { result } = renderHook(() => useActiveExport(), { wrapper })
  await waitFor(() => expect(result.current.view?.kind).toBe('ready'))
  act(() => result.current.startDownload())
  await waitFor(() => expect(result.current.view?.kind).toBe('downloading'))

  act(() => control.dropNetwork())
  act(() => result.current.cancel())
  await waitFor(() => expect(result.current.view).toEqual({
    kind: 'cancel-failed',
    text: 'Download stopped. The export is still on the server.',
  }))

  act(() => control.restoreNetwork())
  act(() => result.current.cancel())
  await waitFor(() => expect(result.current.view).toEqual({ kind: 'cancelled', text: 'Export cancelled.' }))
  expect(log.entries.get().filter((e) => e.method === 'DELETE').map((e) => e.status)).toEqual([204, 'network-error'])
  vi.restoreAllMocks()
})

test('a Cancel that lands once the file is saved changes nothing', async () => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  control.settings.set((s) => ({ ...s, downloadSpeed: 'slow' }))
  const { exportId } = await createExport(request, 'key-4')
  saveActiveExport(browserStorage(), { exportId, request, downloading: false })
  now += 10 * 60_000
  const { result } = renderHook(() => useActiveExport(), { wrapper })
  await waitFor(() => expect(result.current.view?.kind).toBe('ready'))
  act(() => result.current.startDownload())
  await waitFor(() => expect(result.current.view?.kind).toBe('downloading'))
  // The Cancel the user pressed while the tray still showed the download…
  const cancelFromTheTray = result.current.cancel

  // …is handled only after the last byte arrived and the file was saved.
  act(() => control.settings.set((s) => ({ ...s, downloadSpeed: 'fast' })))
  await waitFor(() => expect(result.current.view?.kind).toBe('downloaded'))
  act(() => cancelFromTheTray())

  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(result.current.view?.kind).toBe('downloaded')
  expect(result.current.cancelling).toBe(false)
  expect(log.entries.get().some((e) => e.method === 'DELETE')).toBe(false)
  vi.restoreAllMocks()
})
