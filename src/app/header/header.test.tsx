// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { createMemoryStorage } from '@/shared/lib/storage'
import { createThemeMode } from '@/shared/theme/theme-mode'
import { ThemeModeContext } from '@/shared/theme/theme-context'
import { AuthorCredit } from './AuthorCredit'
import { ThemeToggle } from './ThemeToggle'

const lightSystem = { matches: false, addEventListener: () => {}, removeEventListener: () => {} }

afterEach(() => {
  cleanup()
  delete document.documentElement.dataset.mode
})

test('the dark mode button says whether dark mode is on and switches the page', () => {
  const mode = createThemeMode({ storage: createMemoryStorage(), media: lightSystem, root: document.documentElement })
  render(
    <ThemeModeContext.Provider value={mode}>
      <ThemeToggle />
    </ThemeModeContext.Provider>,
  )
  const button = screen.getByRole('button', { name: 'Dark mode' })
  expect(button.getAttribute('aria-pressed')).toBe('false')

  fireEvent.click(button)

  expect(button.getAttribute('aria-pressed')).toBe('true')
  expect(document.documentElement.dataset.mode).toBe('dark')

  fireEvent.click(button)

  expect(button.getAttribute('aria-pressed')).toBe('false')
  expect(document.documentElement.dataset.mode).toBe('light')
})

test('the credit names the author, shows the GitHub mark and opens their profile in a new tab', () => {
  render(<AuthorCredit />)
  const link = screen.getByRole('link', { name: 'Created by TinBui on GitHub (opens in a new tab)' })

  expect(link.getAttribute('href')).toBe('https://github.com/btrongtin')
  expect(link.getAttribute('target')).toBe('_blank')
  expect(link.getAttribute('rel')).toContain('noopener')
  // The mark is decoration: the link's name already says GitHub.
  expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
})
