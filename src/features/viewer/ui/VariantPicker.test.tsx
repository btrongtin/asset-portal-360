// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { VariantPicker } from './VariantPicker'

afterEach(cleanup)

const VARIANTS = [
  { id: 'stone', name: 'Stone' },
  { id: 'fjord', name: 'Fjord' },
]

test('shows each colour and marks the current one', () => {
  render(<VariantPicker variants={VARIANTS} value="stone" onChange={vi.fn()} />)

  expect(screen.getByRole('radiogroup', { name: 'Colour' })).toBeTruthy()
  expect(screen.getByRole('radio', { name: 'Stone' }).getAttribute('aria-checked')).toBe('true')
  expect(screen.getByRole('radio', { name: 'Fjord' }).getAttribute('aria-checked')).toBe('false')
})

test('reports the chosen colour', () => {
  const onChange = vi.fn()
  render(<VariantPicker variants={VARIANTS} value="stone" onChange={onChange} />)

  fireEvent.click(screen.getByRole('radio', { name: 'Fjord' }))

  expect(onChange).toHaveBeenCalledWith('fjord')
})

test('clicking the current colour keeps it selected', () => {
  const onChange = vi.fn()
  render(<VariantPicker variants={VARIANTS} value="stone" onChange={onChange} />)

  fireEvent.click(screen.getByRole('radio', { name: 'Stone' }))

  expect(onChange).not.toHaveBeenCalled()
})
