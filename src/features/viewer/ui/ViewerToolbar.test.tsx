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

test('zoom out is disabled at 1x', () => {
  render(<ViewerToolbar scale={1} onZoomIn={vi.fn()} onZoomOut={vi.fn()} />)

  expect(zoomOut().disabled).toBe(true)
  expect(zoomIn().disabled).toBe(false)
})

test('zoom in is disabled at the maximum zoom', () => {
  render(<ViewerToolbar scale={4} onZoomIn={vi.fn()} onZoomOut={vi.fn()} />)

  expect(zoomIn().disabled).toBe(true)
  expect(zoomOut().disabled).toBe(false)
})

test('groups the controls under an accessible name', () => {
  render(<ViewerToolbar scale={1} onZoomIn={vi.fn()} onZoomOut={vi.fn()} />)

  expect(screen.getByRole('group', { name: 'Zoom' })).toBeTruthy()
})
