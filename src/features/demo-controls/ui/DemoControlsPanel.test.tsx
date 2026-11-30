// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createDemoControl, type DemoControl } from '@/mocks/control/demo-control'
import { createRequestLog, type RequestLog } from '@/mocks/control/request-log'
import { browserStorage, createMemoryStorage } from '@/shared/lib/storage'
import { DemoContext } from '../demo-context'
import { DemoControlsPanel, DEMO_CONTROLS_TITLE } from './DemoControlsPanel'

let control: DemoControl
let log: RequestLog
let reload: ReturnType<typeof vi.fn<() => void>>

beforeEach(() => {
  localStorage.clear()
  control = createDemoControl(createMemoryStorage())
  log = createRequestLog()
  reload = vi.fn<() => void>()
  render(
    <DemoContext.Provider value={{ control, log }}>
      <DemoControlsPanel reload={reload} />
    </DemoContext.Provider>,
  )
})

afterEach(cleanup)

function open() {
  fireEvent.click(screen.getByRole('button', { name: 'Demo controls' }))
  return screen.getByRole('region', { name: DEMO_CONTROLS_TITLE })
}

test('starts collapsed behind a Demo controls button', () => {
  const trigger = screen.getByRole('button', { name: 'Demo controls' })
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByRole('region', { name: DEMO_CONTROLS_TITLE })).toBeNull()
  open()
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  expect(DEMO_CONTROLS_TITLE).toBe('Demo controls — simulates server and network behaviour')
})

test('drops and restores the simulated network', () => {
  const panel = open()
  fireEvent.click(within(panel).getByRole('button', { name: 'Drop network now' }))
  expect(control.network.get().down).toBe(true)
  fireEvent.click(within(panel).getByRole('button', { name: 'Restore network' }))
  expect(control.network.get().down).toBe(false)
  expect(within(panel).getByRole('button', { name: 'Drop network now' })).toBeTruthy()
})

test('follows a network change made elsewhere', () => {
  const panel = open()
  act(() => control.dropNetwork())
  expect(within(panel).getByRole('button', { name: 'Restore network' })).toBeTruthy()
})

test('speed choices write the demo settings', () => {
  const panel = open()
  const download = within(panel).getByRole('radiogroup', { name: 'Download speed' })
  expect(within(download).getByRole('radio', { name: 'Normal' }).getAttribute('aria-checked')).toBe('true')
  fireEvent.click(within(download).getByRole('radio', { name: 'Slow' }))
  expect(control.settings.get().downloadSpeed).toBe('slow')

  const packaging = within(panel).getByRole('radiogroup', { name: 'Packaging speed' })
  fireEvent.click(within(packaging).getByRole('radio', { name: 'Fast' }))
  expect(control.settings.get().packagingSpeed).toBe('fast')
})

test('server switches write the demo settings', () => {
  const panel = open()
  const switches = [
    ['Fail next packaging', 'failNextPackaging'],
    ['Server ignores Range', 'ignoreRange'],
    ['File changes mid-download', 'fileChangesMidDownload'],
    ['Fail some frames', 'failSomeFrames'],
    ['File requests fail (server error)', 'failFileRequests'],
  ] as const
  for (const [label, key] of switches) {
    const box = within(panel).getByRole('checkbox', { name: label })
    expect(box.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(box)
    expect(control.settings.get()[key]).toBe(true)
  }
})

test('the request log lists the newest request first', () => {
  const panel = open()
  act(() => {
    log.add({ time: 0, method: 'GET', url: '/api/products/wrenmoor-sofa', status: 200, range: null, ifRange: null, bytes: 2400 })
    log.add({
      time: 1,
      method: 'GET',
      url: '/api/exports/3f2a9c1e-7b4d-4e8a-9f10-2b3c4d5e6f70/file',
      status: 206,
      range: 'bytes=7000000-',
      ifRange: '"3f2a9c1e-7b4d-4e8a-9f10-2b3c4d5e6f70-v0"',
      bytes: 4_600_000,
    })
  })
  const table = within(panel).getByRole('table', { name: 'Request log' })
  const rows = within(table).getAllByRole('row').slice(1)
  expect(rows).toHaveLength(2)
  const first = within(rows[0]).getAllByRole('cell').map((cell) => cell.textContent)
  expect(first).toEqual(['GET', '/api/exports/3f2a9c1e…/file', '206', 'bytes=7000000-', '"3f2a9c1e-7b4d-4e8a-9f10-2b3c4d5e6f70-v0"', '4.6 MB'])
  expect(within(rows[1]).getAllByRole('cell')[1].textContent).toBe('/api/products/wrenmoor-sofa')
})

test('an empty log says so', () => {
  const panel = open()
  expect(within(panel).getByText('No requests yet.')).toBeTruthy()
})

test('Reset demo resets the mock, the log and the active export, then reloads', () => {
  const panel = open()
  act(() => {
    control.settings.set((s) => ({ ...s, ignoreRange: true }))
    log.add({ time: 0, method: 'GET', url: '/a', status: 200, range: null, ifRange: null, bytes: 1 })
  })
  browserStorage().setItem('portal:active-export', '{}')

  fireEvent.click(within(panel).getByRole('button', { name: 'Reset demo' }))
  expect(control.settings.get().ignoreRange).toBe(false)
  expect(log.entries.get()).toEqual([])
  expect(browserStorage().getItem('portal:active-export')).toBeNull()
  expect(reload).toHaveBeenCalledOnce()
})
