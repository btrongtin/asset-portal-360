// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { ViewerProgress } from './ViewerProgress'

afterEach(cleanup)

test('shows how many frames have loaded', () => {
  render(<ViewerProgress loaded={12} failed={0} total={72} onRetry={vi.fn()} />)
  expect(screen.getByText('Loading 12/72')).toBeTruthy()
  expect(screen.getByRole('progressbar', { name: 'Loading frames' }).getAttribute('aria-valuenow')).toBe('12')
})

test('disappears once every frame has loaded or been skipped', () => {
  const { container } = render(<ViewerProgress loaded={70} failed={2} total={72} onRetry={vi.fn()} />)
  expect(container.textContent).toBe('')
})

test('explains when no frame could be loaded and offers a retry', () => {
  const onRetry = vi.fn()
  render(<ViewerProgress loaded={0} failed={72} total={72} onRetry={onRetry} />)

  expect(screen.getByRole('alert').textContent).toContain("Couldn't load the images.")
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(onRetry).toHaveBeenCalledOnce()
})
