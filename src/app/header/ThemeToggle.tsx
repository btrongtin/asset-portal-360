import { Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useCurrentMode, useThemeMode } from '@/shared/theme/theme-context'

/** A toggle button: its name stays "Dark mode", `aria-pressed` says whether it is on. */
export function ThemeToggle() {
  const controller = useThemeMode()
  const dark = useCurrentMode(controller) === 'dark'
  const Icon = dark ? Sun : Moon
  return (
    <Button variant="outline" size="icon" aria-label="Dark mode" aria-pressed={dark} onClick={controller.toggle}>
      <Icon aria-hidden="true" className="size-5" />
    </Button>
  )
}
