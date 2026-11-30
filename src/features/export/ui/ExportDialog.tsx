import { useMutation } from '@tanstack/react-query'
import { cn } from 'cn'
import { type FormEvent, useId, useState } from 'react'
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

interface ExportDialogProps {
  product: Product
  /** Keeps the dialog closed, e.g. while another export is still running. */
  disabled?: boolean
  onCreated: (entry: ActiveExport) => void
}

/** "Export images": pick colours and a preset, see the API's estimate, create the packaging job. */
export function ExportDialog({ product, disabled = false, onCreated }: ExportDialogProps) {
  const [open, setOpen] = useState(false)
  // A new form (fresh choices and a fresh Idempotency-Key) every time the dialog opens.
  const [session, setSession] = useState(0)

  const onOpenChange = (next: boolean) => {
    if (next) setSession((n) => n + 1)
    setOpen(next)
  }

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Export images"
      description={`Package the ${product.name} frames for download.`}
      trigger={
        <Button size="lg" className="self-start" disabled={disabled}>
          Export images
        </Button>
      }
    >
      <ExportForm
        key={session}
        product={product}
        onCancel={() => setOpen(false)}
        onCreated={(entry) => {
          onCreated(entry)
          setOpen(false)
        }}
      />
    </ResponsiveDialog>
  )
}

interface ExportFormProps {
  product: Product
  onCancel: () => void
  onCreated: (entry: ActiveExport) => void
}

function ExportForm({ product, onCancel, onCreated }: ExportFormProps) {
  const [variantIds, setVariantIds] = useState(() => product.variants.map((variant) => variant.id))
  const [preset, setPreset] = useState<ExportPresetId>(DEFAULT_PRESET)
  // Same key for every attempt from this form: a retry after a lost response cannot create a second job.
  const [idempotencyKey] = useState(randomId)
  const ids = useId()

  const request: CreateExportRequest | null =
    variantIds.length > 0 ? { productId: product.id, variantIds, preset } : null

  const create = useMutation({
    mutationFn: (req: CreateExportRequest) => createExport(req, idempotencyKey),
    onSuccess: ({ exportId }, req) => {
      const entry: ActiveExport = { exportId, request: req, downloading: false }
      saveActiveExport(browserStorage(), entry)
      onCreated(entry)
    },
  })

  const toggleVariant = (id: string, checked: boolean) => {
    // Keep catalogue order whatever the click order.
    const chosen = new Set(variantIds)
    if (checked) chosen.add(id)
    else chosen.delete(id)
    setVariantIds(product.variants.map((variant) => variant.id).filter((variantId) => chosen.has(variantId)))
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (request && !create.isPending) create.mutate(request)
  }

  return (
    <form onSubmit={onSubmit} className="flex min-h-0 flex-col gap-5">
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
            onValueChange={(value) => setPreset(value as ExportPresetId)}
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

        {create.isError && (
          <Alert variant="destructive">
            <AlertDescription className="text-error">
              {create.error instanceof NetworkError
                ? "Couldn't reach the server. Check your connection and try again."
                : "Couldn't start the export (server error). Try again."}
            </AlertDescription>
          </Alert>
        )}
      </ResponsiveDialogBody>

      <ResponsiveDialogFooter summary={<Estimate request={request} />}>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!request || create.isPending}>
          {create.isPending ? 'Exporting…' : 'Export'}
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
