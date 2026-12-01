import { createContext, useContext, useSyncExternalStore } from 'react'
import { browserStorage } from '@/shared/lib/storage'
import { createThemeMode, type ThemeMode, type ThemeModeController } from './theme-mode'

export const ThemeModeContext = createContext<ThemeModeController | null>(null)

let browserThemeMode: ThemeModeController | null = null

/** The provided controller, or the page's own (localStorage + the system setting) when none wraps the tree. */
export function useThemeMode(): ThemeModeController {
  const provided = useContext(ThemeModeContext)
  if (provided) return provided
  browserThemeMode ??= createThemeMode({
    storage: browserStorage(),
    media: window.matchMedia('(prefers-color-scheme: dark)'),
    root: document.documentElement,
  })
  return browserThemeMode
}

/** The current mode; re-renders when it changes. */
export function useCurrentMode(controller: ThemeModeController): ThemeMode {
  return useSyncExternalStore(controller.subscribe, controller.get)
}
