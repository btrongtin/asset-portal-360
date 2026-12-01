import { cn } from 'cn'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DemoControlsPanel } from '@/features/demo-controls/ui/DemoControlsPanel'
import { ExportDialog } from '@/features/export/ui/ExportDialog'
import { ExportStatusAnnouncer, ExportTray } from '@/features/export/ui/ExportTray'
import { useActiveExport } from '@/features/export/ui/use-active-export'
import { useProduct } from '@/features/viewer/api/use-product'
import { ProductViewer } from '@/features/viewer/ui/ProductViewer'
import { VariantPicker } from '@/features/viewer/ui/VariantPicker'
import { AuthorCredit } from './header/AuthorCredit'
import { ThemeToggle } from './header/ThemeToggle'

const PORTAL_NAME = 'Lumenfold Portal'
const PRODUCT_ID = 'wrenmoor-sofa'

function Breadcrumb({ items }: { items: string[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex h-14 min-w-0 flex-1 items-center">
      <ol className="flex min-w-0 items-center gap-2 text-sm text-ink-3">
        {items.map((item, index) => {
          const isFirst = index === 0
          const isLast = index === items.length - 1 && !isFirst
          // Phones drop the current page (the h1 just below names it) so the header row keeps the credit;
          // the portal name never shrinks, the middle crumb truncates.
          return (
            <li
              key={item}
              className={cn('flex items-center gap-2', isFirst ? 'shrink-0' : 'min-w-0', isLast && 'max-sm:hidden')}
            >
              {!isFirst && <span aria-hidden="true">›</span>}
              <span
                aria-current={isLast ? 'page' : undefined}
                className={isFirst ? 'font-semibold whitespace-nowrap text-ink' : isLast ? 'truncate text-ink-2' : 'truncate'}
              >
                {item}
              </span>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/** Brand + product name, with placeholders of the same height while loading so nothing shifts. */
function ProductTitle({ brand, name }: { brand?: string; name?: string }) {
  if (!name) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm text-ink-3">Loading product…</p>
        <div aria-hidden="true" className="h-[1.25em] w-[9em] max-w-full rounded-input bg-paper-3 text-3xl" />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-ink-3">{brand}</p>
      <h1 className="text-3xl leading-tight">{name}</h1>
    </div>
  )
}

export function App() {
  const { data: product, isError, refetch } = useProduct(PRODUCT_ID)
  const crumbs = product ? [PORTAL_NAME, product.brand, product.name] : [PORTAL_NAME]
  const [variantId, setVariantId] = useState<string>()
  const variant = product?.variants.find((candidate) => candidate.id === variantId) ?? product?.variants[0]
  const activeExport = useActiveExport()
  const exportTriggerRef = useRef<HTMLButtonElement>(null)

  return (
    // A column, so the phone tray (sticky, last) rests on the bottom edge even on a short page.
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b bg-paper">
        {/* Wraps so that, on phones, the open Demo controls panel sits on its own row below. */}
        <div className="mx-auto flex max-w-(--container) flex-wrap items-center gap-x-3 px-(--gutter)">
          <Breadcrumb items={crumbs} />
          <ThemeToggle />
          <AuthorCredit />
          <DemoControlsPanel />
        </div>
      </header>

      {/* md+: room at the end so the page scrolls clear of the floating Demo controls button and tray. */}
      <main className="mx-auto grid w-full max-w-(--container) flex-1 content-start gap-6 px-(--gutter) py-6 md:pb-24 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10 lg:pt-10">
        <section aria-label="360 view" className="min-w-0">
          <div className="stage aspect-16/10 w-full overflow-hidden rounded-card border shadow-card">
            {product && variant && <ProductViewer variant={variant} productName={product.name} />}
          </div>
        </section>

        <aside className="flex min-w-0 flex-col gap-6">
          {isError ? (
            <div role="alert" className="flex flex-col items-start gap-3">
              <p className="text-ink-2">Couldn't load the product. Check your connection and try again.</p>
              <Button variant="outline" onClick={() => void refetch()}>
                Retry
              </Button>
            </div>
          ) : (
            <ProductTitle brand={product?.brand} name={product?.name} />
          )}
          {product && variant && product.variants.length > 1 && (
            <VariantPicker variants={product.variants} value={variant.id} onChange={setVariantId} />
          )}
          <p className="max-w-[40ch] text-ink-2">
            Drag to turn the sofa, zoom in to check the fabric, then export the image set you need.
          </p>
          {product ? (
            <ExportDialog
              product={product}
              lockedReason={activeExport.busy ? 'You can start another export when this one finishes.' : null}
              triggerRef={exportTriggerRef}
              onCreated={activeExport.start}
            />
          ) : (
            <Button size="lg" className="self-start" disabled>
              Export images
            </Button>
          )}
        </aside>
      </main>

      {activeExport.view && (
        <ExportTray
          view={activeExport.view}
          onCancel={activeExport.cancel}
          cancelling={activeExport.cancelling}
          cancelError={activeExport.cancelError}
          onRetryPackaging={activeExport.retryPackaging}
          retryingPackaging={activeExport.retryingPackaging}
          retryPackagingError={activeExport.retryPackagingError}
          onRetryPolling={activeExport.retryPolling}
          onDownload={activeExport.startDownload}
          onResumeDownload={activeExport.resumeDownload}
          onDismiss={() => {
            activeExport.dismiss()
            // The tray and its Close button are gone: hand focus back to where exports start.
            exportTriggerRef.current?.focus()
          }}
        />
      )}
      <ExportStatusAnnouncer view={activeExport.view} />
    </div>
  )
}
