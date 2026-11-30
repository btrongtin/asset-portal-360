import { useMutation } from '@tanstack/react-query'
import { cn } from 'cn'
import { type FormEvent, type Ref, useId, useState } from 'react'
import { ResponsiveDialog, ResponsiveDialogBody, ResponsiveDialogFooter } from '@/components/responsive-dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import type { CreateExportRequest } from '@/domain/export'
import type { ExportPresetId, Product } from '@/domain/product'
import { NetworkError } from '@/shared/api/http'
import { formatBytes } from '@/shared/lib/format'
import { randomId } from '@/shared/lib/id'
import { browserStorage } from '@/shared/lib/storage'
import { createExport } from '../api/exports-api'
import { useEstimate } from '../api/use-estimate'
import { type ActiveExport, saveActiveExport } from '../core/export-storage'

const DEFAULT_PRESET: ExportPresetId = 'web-1600'

interface Choices {
  variantIds: string[]
  preset: ExportPresetId
  /** One key per opening: a retry after a lost response cannot create a second job. */
  idempotencyKey: string
}

const freshChoices = (product: Product): Choices => ({
  variantIds: product.variants.map((variant) => variant.id),
  preset: DEFAULT_PRESET,
  idempotencyKey: randomId(),
})

interface ExportDialogProps {
  product: Product
  /** Why a new export cannot start yet (another one is running); the trigger stays focusable and says so. */
  lockedReason?: string | null
  triggerRef?: Ref<HTMLButtonElement>
  onCreated: (entry: ActiveExport) => void
}

/** "Export images": pick colours and a preset, see the API's estimate, create the packaging job. */
export function ExportDialog({ product, lockedReason = null, triggerRef, onCreated }: ExportDialogProps) {
  const [open, setOpen] = useState(false)
  // Held here rather than in the form: crossing the 768px breakpoint swaps Dialog for Drawer
  // and remounts the form, which must not lose the choices, the key or a pending request.
  const [choices, setChoices] = useState(() => freshChoices(product))
  const noteId = useId()

  const create = useMutation({
    mutationFn: ({ request, key }: { request: CreateExportRequest; key: string }) => createExport(request, key),
    onSuccess: ({ exportId }, { request }) => {
      const entry: ActiveExport = { exportId, request, downloading: false }
      saveActiveExport(browserStorage(), entry)
      onCreated(entry)
      setOpen(false)
    },
  })

  const onOpenChange = (next: boolean) => {
    // Closing would not stop the request: the job would appear in the tray anyway.
    if (!next && create.isPending) return
    if (next) {
      if (lockedReason) return
      setChoices(freshChoices(product))
      create.reset()
    }
    setOpen(next)
  }

  return (
    <div className="flex flex-col gap-2">
      <ResponsiveDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Export images"
        description={`Package the ${product.name} frames for download.`}
        trigger={
          // aria-disabled rather than disabled: focus can come back here after Export and the note is read out.
          <Button
            ref={triggerRef}
            size="lg"
            className="self-start"
            aria-disabled={lockedReason ? true : undefined}
            aria-describedby={lockedReason ? noteId : undefined}
          >
            Export images
          </Button>
        }
      >
        <ExportForm
          product={product}
          choices={choices}
          onChange={setChoices}
          pending={create.isPending}
          error={create.error}
          onSubmit={(request) => create.mutate({ request, key: choices.idempotencyKey })}
          onCancel={() => setOpen(false)}
        />
      </ResponsiveDialog>
      {lockedReason && (
        <p id={noteId} className="text-sm text-ink-3">
          {lockedReason}
        </p>
      )}
    </div>
  )
}

interface ExportFormProps {
  product: Product
  choices: Choices
  onChange: (choices: Choices) => void
  pending: boolean
  error: Error | null
  onSubmit: (request: CreateExportRequest) => void
  onCancel: () => void
}

function ExportForm({ product, choices, onChange, pending, error, onSubmit, onCancel }: ExportFormProps) {
  const { variantIds, preset } = choices
  const ids = useId()

  const request: CreateExportRequest | null =
    variantIds.length > 0 ? { productId: product.id, variantIds, preset } : null

  const toggleVariant = (id: string, checked: boolean) => {
    // Keep catalogue order whatever the click order.
    const chosen = new Set(variantIds)
    if (checked) chosen.add(id)
    else chosen.delete(id)
    onChange({ ...choices, variantIds: product.variants.map((v) => v.id).filter((variantId) => chosen.has(variantId)) })
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (request && !pending) onSubmit(request)
  }

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-col gap-5">
      <ResponsiveDialogBody>
        <fieldset className="flex flex-col">
          <legend className="mb-1 text-sm font-medium text-ink-2">Colours</legend>
          {product.variants.map((variant) => {
            const id = `${ids}-variant-${variant.id}`
            return (
              <div key={variant.id} className="flex h-10 items-center gap-3">
                <Checkbox
                  id={id}
                  checked={variantIds.includes(variant.id)}
                  onCheckedChange={(checked) => toggleVariant(variant.id, checked === true)}
                />
                <label htmlFor={id} className="flex-1 cursor-pointer select-none">
                  {variant.name}
                </label>
              </div>
            )
          })}
        </fieldset>

        <fieldset className="flex flex-col">
          <legend id={`${ids}-format`} className="mb-1 text-sm font-medium text-ink-2">
            Format
          </legend>
          <RadioGroup
            aria-labelledby={`${ids}-format`}
            value={preset}
            onValueChange={(value) => onChange({ ...choices, preset: value as ExportPresetId })}
            className="gap-0"
          >
            {product.exportPresets.map((option) => {
              const id = `${ids}-preset-${option.id}`
              return (
                <div key={option.id} className="flex h-10 items-center gap-3">
                  <RadioGroupItem id={id} value={option.id} />
                  <label htmlFor={id} className="flex-1 cursor-pointer select-none">
                    {option.label}
                  </label>
                </div>
              )
            })}
          </RadioGroup>
        </fieldset>

        {error && (
          <Alert variant="destructive">
            <AlertDescription className="text-error">
              {error instanceof NetworkError
                ? "Couldn't reach the server. Check your connection and try again."
                : "Couldn't start the export (server error). Try again."}
            </AlertDescription>
          </Alert>
        )}
      </ResponsiveDialogBody>

      <ResponsiveDialogFooter summary={<Estimate request={request} />}>
        {/* aria-disabled keeps focus here while the export is created; closing then would not stop it. */}
        <Button
          type="button"
          variant="outline"
          aria-disabled={pending ? true : undefined}
          onClick={() => {
            if (!pending) onCancel()
          }}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={!request || pending}>
          {pending ? 'Exporting…' : 'Export'}
        </Button>
      </ResponsiveDialogFooter>
    </form>
  )
}

/** The API's estimate for the current choices; the previous one stays, dimmed, while a new one loads. */
function Estimate({ request }: { request: CreateExportRequest | null }) {
  const estimate = useEstimate(request)

  let text: string
  if (!request) text = 'Choose at least one colour.'
  else if (estimate.data) text = `${estimate.data.fileCount} images, about ${formatBytes(estimate.data.sizeBytes)}`
  else if (estimate.isError) text = "Couldn't estimate the size."
  else text = 'Estimating size…'

  const updating = request !== null && estimate.isPlaceholderData
  return (
    <p
      aria-live="polite"
      aria-busy={updating}
      className={cn(
        'text-ink-2 tabular-nums transition-opacity duration-(--dur-short) ease-out',
        updating && 'opacity-60',
      )}
    >
      {text}
    </p>
  )
}
