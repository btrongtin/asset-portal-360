import type { KeyValueStorage } from '@/shared/lib/storage'
import { createStore } from '@/shared/lib/store'

export type ThemeMode = 'light' | 'dark'

/** Outside the `demo:` and `mock:` prefixes, so Reset demo keeps the reader's choice. */
export const MODE_STORAGE_KEY = 'ui:mode'

/** The part of `matchMedia('(prefers-color-scheme: dark)')` the theme listens to. */
export interface ModeMedia {
  readonly matches: boolean
  addEventListener(type: 'change', listener: () => void): void
  removeEventListener(type: 'change', listener: () => void): void
}

export interface ThemeModeController {
  get(): ThemeMode
  subscribe(listener: () => void): () => void
  toggle(): void
  dispose(): void
}

/** A saved choice wins; without one (or with an unknown value) the system setting decides. */
export function resolveMode(stored: string | null, prefersDark: boolean): ThemeMode {
  if (stored === 'light' || stored === 'dark') return stored
  return prefersDark ? 'dark' : 'light'
}

function applyMode(root: HTMLElement, mode: ThemeMode): void {
  root.dataset.mode = mode
  // Native controls and scrollbars follow the page.
  root.style.colorScheme = mode
}

/**
 * Light or dark for the page: `data-mode` on the root element drives the tokens. index.html sets the
 * same attribute before the first paint (an inline copy of resolveMode, checked by the tests).
 */
export function createThemeMode({
  storage,
  media,
  root,
}: {
  storage: KeyValueStorage
  media: ModeMedia
  root: HTMLElement
}): ThemeModeController {
  const store = createStore(resolveMode(storage.getItem(MODE_STORAGE_KEY), media.matches))
  applyMode(root, store.get())

  const set = (mode: ThemeMode) => {
    store.set(mode)
    applyMode(root, mode)
  }
  const onSystemChange = () => {
    if (storage.getItem(MODE_STORAGE_KEY) === null) set(media.matches ? 'dark' : 'light')
  }
  media.addEventListener('change', onSystemChange)

  return {
    get: store.get,
    subscribe: store.subscribe,
    toggle() {
      const next = store.get() === 'dark' ? 'light' : 'dark'
      storage.setItem(MODE_STORAGE_KEY, next)
      set(next)
    },
    dispose: () => media.removeEventListener('change', onSystemChange),
  }
}
