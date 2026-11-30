// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { http } from 'msw/http'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Providers } from '@/app/providers'
import { createHandlers } from '@/mocks/handlers'
import { product } from '@/mocks/data/product'
import { createMockNetwork, type MockNetwork } from '@/mocks/network'
import { createTestContext } from '@/mocks/server/test-context'
import { ExportDialog } from './ExportDialog'

let network: MockNetwork
let answerPost: () => void

beforeEach(async () => {
  localStorage.clear()
  // Desktop layout: the Dialog, not the Drawer.
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  // The POST waits until the test lets it through.
  const held = new Promise<void>((resolve) => {
    answerPost = resolve
  })
  const holdPost = http.post('/api/exports', async () => {
    await held
    return undefined
  })
  network = createMockNetwork([holdPost, ...createHandlers(createTestContext())])
  await network.enable()
})

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  await network.disable()
})

function renderDialog(onCreated = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <Providers client={client}>
      <ExportDialog product={product} triggerRef={{ current: null }} onCreated={onCreated} />
    </Providers>,
  )
  return onCreated
}

test('while the export is being created the dialog cannot be dismissed', async () => {
  const onCreated = renderDialog()
  fireEvent.click(screen.getByRole('button', { name: 'Export images' }))
  const dialog = await screen.findByRole('dialog', { name: 'Export images' })
  fireEvent.click(await screen.findByRole('button', { name: 'Export' }))
  await screen.findByRole('button', { name: 'Exporting…' })

  const cancel = screen.getByRole('button', { name: 'Cancel' })
  expect(cancel.getAttribute('aria-disabled')).toBe('true')
  fireEvent.click(cancel)
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(screen.getByRole('dialog', { name: 'Export images' })).toBeTruthy()

  act(() => answerPost())
  await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('Cancel closes the dialog when nothing is pending', async () => {
  renderDialog()
  fireEvent.click(screen.getByRole('button', { name: 'Export images' }))
  await screen.findByRole('dialog', { name: 'Export images' })
  const cancel = screen.getByRole('button', { name: 'Cancel' })
  expect(cancel.getAttribute('aria-disabled')).toBeNull()
  fireEvent.click(cancel)
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

