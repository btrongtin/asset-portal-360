// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { createMemoryStorage } from '@/shared/lib/storage'
import { createThemeMode, MODE_STORAGE_KEY, resolveMode, type ModeMedia } from './theme-mode'

function fakeMedia(matches: boolean): ModeMedia & { change(next: boolean): void } {
  const listeners = new Set<() => void>()
  const media = {
    matches,
    addEventListener: (_: 'change', listener: () => void) => void listeners.add(listener),
    removeEventListener: (_: 'change', listener: () => void) => void listeners.delete(listener),
    change(next: boolean) {
      media.matches = next
      for (const listener of listeners) listener()
    },
  }
  return media
}

afterEach(() => {
  delete document.documentElement.dataset.mode
  document.documentElement.style.colorScheme = ''
})

test('a saved choice wins over the system setting; without one the system decides', () => {
  expect(resolveMode('dark', false)).toBe('dark')
  expect(resolveMode('light', true)).toBe('light')
  expect(resolveMode(null, true)).toBe('dark')
  expect(resolveMode(null, false)).toBe('light')
  expect(resolveMode('sepia', true)).toBe('dark')
})

test('applies the resolved mode to the page at once', () => {
  const root = document.documentElement
  const mode = createThemeMode({ storage: createMemoryStorage(), media: fakeMedia(true), root })

  expect(mode.get()).toBe('dark')
  expect(root.dataset.mode).toBe('dark')
  expect(root.style.colorScheme).toBe('dark')
})

test('toggle switches the page, saves the choice and tells subscribers', () => {
  const storage = createMemoryStorage()
  const root = document.documentElement
  const mode = createThemeMode({ storage, media: fakeMedia(false), root })
  let notified = 0
  mode.subscribe(() => notified++)

  mode.toggle()

  expect(mode.get()).toBe('dark')
  expect(root.dataset.mode).toBe('dark')
  expect(storage.getItem(MODE_STORAGE_KEY)).toBe('dark')
  expect(notified).toBe(1)
})

test('follows a system change until the user picks a mode, then keeps the pick', () => {
  const media = fakeMedia(false)
  const root = document.documentElement
  const mode = createThemeMode({ storage: createMemoryStorage(), media, root })

  media.change(true)
  expect(mode.get()).toBe('dark')
  expect(root.dataset.mode).toBe('dark')

  mode.toggle()
  media.change(false)
  media.change(true)
  expect(mode.get()).toBe('light')
})

test('dispose stops following the system', () => {
  const media = fakeMedia(false)
  const mode = createThemeMode({ storage: createMemoryStorage(), media, root: document.documentElement })

  mode.dispose()
  media.change(true)

  expect(mode.get()).toBe('light')
})

test('the inline script in index.html picks the same mode before the first paint', () => {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1]
  expect(script).toBeTruthy()

  for (const stored of ['light', 'dark', null, 'sepia']) {
    for (const prefersDark of [false, true]) {
      const root = document.documentElement
      delete root.dataset.mode
      const storage = createMemoryStorage()
      if (stored !== null) storage.setItem(MODE_STORAGE_KEY, stored)
      new Function('localStorage', 'matchMedia', 'document', script!)(
        storage,
        () => ({ matches: prefersDark }),
        document,
      )
      expect(root.dataset.mode, `stored ${stored}, system dark ${prefersDark}`).toBe(resolveMode(stored, prefersDark))
      expect(root.style.colorScheme).toBe(resolveMode(stored, prefersDark))
    }
  }
})
