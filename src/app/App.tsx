import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ExportDialog } from '@/features/export/ui/ExportDialog'
import { useProduct } from '@/features/viewer/api/use-product'
import { ProductViewer } from '@/features/viewer/ui/ProductViewer'
import { VariantPicker } from '@/features/viewer/ui/VariantPicker'

const PORTAL_NAME = 'Lumenfold Portal'
const PRODUCT_ID = 'wrenmoor-sofa'

function Breadcrumb({ items }: { items: string[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mx-auto flex h-14 max-w-(--container) items-center px-(--gutter)">
      <ol className="flex min-w-0 items-center gap-2 text-sm text-ink-3">
        {items.map((item, index) => {
          const isFirst = index === 0
          const isLast = index === items.length - 1 && !isFirst
          return (
            <li key={item} className="flex min-w-0 items-center gap-2">
              {!isFirst && <span aria-hidden="true">›</span>}
              <span
                aria-current={isLast ? 'page' : undefined}
                className={isFirst ? 'font-semibold text-ink' : isLast ? 'truncate text-ink-2' : 'truncate'}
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

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-paper">
        <Breadcrumb items={crumbs} />
      </header>

      <main className="mx-auto grid max-w-(--container) gap-6 px-(--gutter) py-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10 lg:py-10">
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
            // The progress tray that follows the created export arrives with Task 4.6.
            <ExportDialog product={product} onCreated={() => {}} />
          ) : (
            <Button size="lg" className="self-start" disabled>
              Export images
            </Button>
          )}
        </aside>
      </main>
    </div>
  )
}
