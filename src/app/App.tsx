import { Button } from '@/components/ui/button'

const BREADCRUMB = ['Lumenfold Portal', 'Aldervane', 'Wrenmoor Sofa'] as const

export function App() {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-paper">
        <nav
          aria-label="Breadcrumb"
          className="mx-auto flex h-14 max-w-(--container) items-center px-(--gutter)"
        >
          <ol className="flex min-w-0 items-center gap-2 text-sm text-ink-3">
            {BREADCRUMB.map((item, index) => {
              const isFirst = index === 0
              const isLast = index === BREADCRUMB.length - 1
              return (
                <li key={item} className="flex min-w-0 items-center gap-2">
                  {!isFirst && <span aria-hidden="true">›</span>}
                  <span
                    aria-current={isLast ? 'page' : undefined}
                    className={
                      isFirst ? 'font-semibold text-ink' : isLast ? 'truncate text-ink-2' : 'truncate'
                    }
                  >
                    {item}
                  </span>
                </li>
              )
            })}
          </ol>
        </nav>
      </header>

      <main className="mx-auto grid max-w-(--container) gap-6 px-(--gutter) py-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10 lg:py-10">
        <section aria-label="360 view" className="min-w-0">
          <div className="stage aspect-16/10 w-full rounded-card border shadow-card" />
        </section>

        <aside className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-col gap-1">
            <p className="text-sm text-ink-3">Aldervane</p>
            <h1 className="text-3xl leading-tight">Wrenmoor Sofa</h1>
          </div>
          <p className="max-w-[40ch] text-ink-2">
            Drag to turn the sofa, zoom in to check the fabric, then export the image set you need.
          </p>
          <Button size="lg" className="self-start">
            Export images
          </Button>
        </aside>
      </main>
    </div>
  )
}
