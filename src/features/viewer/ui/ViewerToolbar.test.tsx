// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { ViewerToolbar } from './ViewerToolbar'

afterEach(cleanup)

const zoomIn = () => screen.getByRole('button', { name: 'Zoom in' }) as HTMLButtonElement
const zoomOut = () => screen.getByRole('button', { name: 'Zoom out' }) as HTMLButtonElement

test('calls the zoom handlers', () => {
  const onZoomIn = vi.fn()
  const onZoomOut = vi.fn()
  render(<ViewerToolbar scale={2} onZoomIn={onZoomIn} onZoomOut={onZoomOut} />)

  fireEvent.click(zoomIn())
  fireEvent.click(zoomOut())

  expect(onZoomIn).toHaveBeenCalledTimes(1)
  expect(onZoomOut).toHaveBeenCalledTimes(1)
})

test('zoom out is unavailable at 1x but keeps keyboard focus', () => {
  const onZoomOut = vi.fn()
  render(<ViewerToolbar scale={1} onZoomIn={vi.fn()} onZoomOut={onZoomOut} />)
  zoomOut().focus()

  fireEvent.click(zoomOut())

  expect(zoomOut().getAttribute('aria-disabled')).toBe('true')
  // A disabled button would drop focus to <body> when the last zoom-out step lands.
  expect(zoomOut().disabled).toBe(false)
  expect(document.activeElement).toBe(zoomOut())
  expect(onZoomOut).not.toHaveBeenCalled()
  expect(zoomIn().getAttribute('aria-disabled')).toBe('false')
})

test('zoom in is unavailable at the maximum zoom', () => {
  const onZoomIn = vi.fn()
  render(<ViewerToolbar scale={4} onZoomIn={onZoomIn} onZoomOut={vi.fn()} />)

  fireEvent.click(zoomIn())

  expect(zoomIn().getAttribute('aria-disabled')).toBe('true')
  expect(onZoomIn).not.toHaveBeenCalled()
  expect(zoomOut().getAttribute('aria-disabled')).toBe('false')
})

test('groups the controls under an accessible name', () => {
  render(<ViewerToolbar scale={1} onZoomIn={vi.fn()} onZoomOut={vi.fn()} />)

  expect(screen.getByRole('group', { name: 'Zoom' })).toBeTruthy()
})
