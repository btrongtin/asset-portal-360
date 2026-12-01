// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { HttpResponse, http } from 'msw/http'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createHandlers } from '@/mocks/handlers'
import { createMockNetwork, type MockNetwork } from '@/mocks/network'
import { errorResponse } from '@/mocks/server/responses'
import { createTestContext } from '@/mocks/server/test-context'
import { App } from './App'
import { Providers } from './providers'

let network: MockNetwork | null = null

async function renderApp(handlers = createHandlers(createTestContext())) {
  network = createMockNetwork(handlers)
  await network.enable()
  // No retries: the error state should show as soon as the first request fails.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <Providers client={client}>
      <App />
    </Providers>,
  )
}

beforeEach(() => {
  // Browser APIs the viewer uses that jsdom lacks; the viewer itself is tested in viewer-controller.test.ts.
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await network?.disable()
  network = null
})

test('shows the product name and brand from the API', async () => {
  await renderApp()

  expect(await screen.findByRole('heading', { level: 1, name: 'Wrenmoor Sofa' })).toBeTruthy()
  const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' })
  expect(within(breadcrumb).getByText('Aldervane')).toBeTruthy()
  expect(within(breadcrumb).getByText('Wrenmoor Sofa')).toBeTruthy()
})

test('the header holds the dark mode switch and the author credit', async () => {
  await renderApp()

  const header = screen.getByRole('banner')
  expect(within(header).getByRole('button', { name: 'Dark mode' })).toBeTruthy()
  expect(within(header).getByRole('link', { name: /^Created by TinBui/ })).toBeTruthy()
})

test('says the product is loading until the API answers', async () => {
  await renderApp([http.get('/api/products/:id', () => new Promise<never>(() => {}))])

  expect(screen.getByText('Loading product…')).toBeTruthy()
  expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
})

test('explains a failed load and offers a retry', async () => {
  let fail = true
  await renderApp([
    http.get('/api/products/:id', () =>
      fail
        ? errorResponse(500, { code: 'server_error', message: 'Server error' })
        : HttpResponse.json({ id: 'wrenmoor-sofa', name: 'Wrenmoor Sofa', brand: 'Aldervane', variants: [], exportPresets: [] }),
    ),
  ])

  expect((await screen.findByRole('alert')).textContent).toContain("Couldn't load the product.")
  fail = false
  screen.getByRole('button', { name: 'Retry' }).click()
  expect(await screen.findByRole('heading', { level: 1, name: 'Wrenmoor Sofa' })).toBeTruthy()
})

test('offers the rendered colours, starting with the first', async () => {
  await renderApp()

  const picker = await screen.findByRole('radiogroup', { name: 'Colour' })
  expect(within(picker).getByRole('radio', { name: 'Stone' }).getAttribute('aria-checked')).toBe('true')

  fireEvent.click(within(picker).getByRole('radio', { name: 'Fjord' }))

  expect(within(picker).getByRole('radio', { name: 'Fjord' }).getAttribute('aria-checked')).toBe('true')
})
