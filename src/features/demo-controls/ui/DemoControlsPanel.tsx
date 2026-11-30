import { SlidersHorizontalIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { clearActiveExport } from '@/features/export/core/export-storage'
import type { DemoSettings, Speed } from '@/mocks/control/demo-control'
import { useStore } from '@/shared/hooks/use-store'
import { browserStorage } from '@/shared/lib/storage'
import { useDemo } from '../demo-context'
import { RequestLog } from './RequestLog'

export const DEMO_CONTROLS_TITLE = 'Demo controls — simulates server and network behaviour'

const SPEEDS: { value: Speed; label: string }[] = [
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
]

type Switch = keyof Pick<
  DemoSettings,
  'failNextPackaging' | 'ignoreRange' | 'fileChangesMidDownload' | 'failSomeFrames' | 'failFileRequests'
>

const SWITCHES: { key: Switch; label: string }[] = [
  { key: 'failNextPackaging', label: 'Fail next packaging' },
  { key: 'ignoreRange', label: 'Server ignores Range' },
  { key: 'fileChangesMidDownload', label: 'File changes mid-download' },
  { key: 'failSomeFrames', label: 'Fail some frames' },
  { key: 'failFileRequests', label: 'File requests fail (server error)' },
]

function SpeedPicker(props: { label: string; caption: string; value: Speed; onChange: (speed: Speed) => void }) {
  const labelId = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm text-ink-2">
        <span id={labelId}>{props.label}</span> <span className="text-ink-3">{props.caption}</span>
      </p>
      <ToggleGroup
        type="single"
        value={props.value}
        // Radix reports '' when the selected item is clicked again; a speed is always set.
        onValueChange={(next) => {
          if (next) props.onChange(next as Speed)
        }}
        aria-labelledby={labelId}
        spacing={1}
        className="rounded-input bg-paper-2 p-1"
      >
        {SPEEDS.map((speed) => (
          <ToggleGroupItem key={speed.value} value={speed.value} className="rounded-input">
            {speed.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}

interface DemoControlsPanelProps {
  /** Reset demo ends with a reload so the app starts from a clean mock; injectable for tests. */
  reload?: () => void
}

/**
 * Simulated server and network behaviour (tech-decisions §6): the mock runs inside the
 * page, so turning the real network off cannot break a download. Kept apart from the
 * product UI: a dashed outline and a title that says what it is. Phones: a button in the
 * header row and the panel inline below it; desktop: floating in the bottom left.
 */
export function DemoControlsPanel({ reload = () => window.location.reload() }: DemoControlsPanelProps) {
  const demo = useDemo()
  const [open, setOpen] = useState(false)
  const titleId = useId()
  if (!demo) return null
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="contents">
      <CollapsibleTrigger asChild>
        {/* Icon only in the phone header row, so the breadcrumb keeps its room; the name stays "Demo controls". */}
        <Button
          variant="outline"
          className="ml-auto w-10 shrink-0 border-dashed px-0 md:fixed md:bottom-6 md:left-6 md:z-(--z-sticky) md:w-auto md:px-4 md:shadow-stock"
        >
          <SlidersHorizontalIcon aria-hidden="true" />
          <span className="sr-only md:not-sr-only">Demo controls</span>
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="min-w-0 basis-full pb-4 md:fixed md:bottom-[calc(1.5rem+2.5rem+0.5rem)] md:left-6 md:z-(--z-sticky) md:w-[min(26rem,calc(100vw-22rem-4.5rem))] md:pb-0">
        <section aria-labelledby={titleId}>
          <Panel titleId={titleId} reload={reload} />
        </section>
      </CollapsibleContent>
    </Collapsible>
  )
}

function Panel({ titleId, reload }: { titleId: string; reload: () => void }) {
  const demo = useDemo()
  if (!demo) throw new Error('Panel needs the demo handles')
  const { control, log } = demo
  const settings = useStore(control.settings)
  const network = useStore(control.network)
  const ids = useId()
  const set = (patch: Partial<DemoSettings>) => control.settings.set((current) => ({ ...current, ...patch }))

  const reset = () => {
    control.reset()
    log.clear()
    // The export the tray follows lived in the mock database that was just cleared.
    clearActiveExport(browserStorage())
    reload()
  }

  return (
    <div className="flex min-w-0 flex-col gap-5 rounded-card md:max-h-[calc(100dvh-8rem)] md:overflow-y-auto border border-dashed border-rule-2 bg-paper p-4 md:bg-card md:shadow-stock-lift">
      <h2 id={titleId} className="text-sm font-semibold text-ink">
        {DEMO_CONTROLS_TITLE}
      </h2>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {network.down ? (
            <Button onClick={control.restoreNetwork}>Restore network</Button>
          ) : (
            <Button variant="outline" onClick={control.dropNetwork}>
              Drop network now
            </Button>
          )}
          <p className="text-sm text-ink-3">{network.down ? 'The simulated network is down.' : 'Network up.'}</p>
        </div>
        <SpeedPicker
          label="Download speed"
          caption="0.5, 2 or 10 MB/s"
          value={settings.downloadSpeed}
          onChange={(downloadSpeed) => set({ downloadSpeed })}
        />
        <SpeedPicker
          label="Packaging speed"
          caption="200, 60 or 15 ms per image"
          value={settings.packagingSpeed}
          onChange={(packagingSpeed) => set({ packagingSpeed })}
        />
      </div>

      <fieldset className="flex flex-col">
        <legend className="mb-1 text-sm text-ink-2">Server behaviour</legend>
        {SWITCHES.map(({ key, label }) => {
          const id = `${ids}-${key}`
          return (
            <div key={key} className="flex h-10 items-center gap-3">
              <Checkbox id={id} checked={settings[key]} onCheckedChange={(checked) => set({ [key]: checked === true })} />
              <label htmlFor={id} className="flex-1 cursor-pointer select-none">
                {label}
              </label>
            </div>
          )
        })}
      </fieldset>

      <div className="flex min-w-0 flex-col gap-2">
        <h3 className="text-sm text-ink-2">Request log</h3>
        <RequestLog log={log} />
      </div>

      <Button variant="outline" className="self-start" onClick={reset}>
        Reset demo
      </Button>
    </div>
  )
}
