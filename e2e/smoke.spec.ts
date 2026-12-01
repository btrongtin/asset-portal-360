import { expect, test } from '@playwright/test'

test('renders the portal shell', async ({ page }) => {
  await page.goto('/')
  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(breadcrumb.getByText('Lumenfold Portal')).toBeVisible()
  // Brand and name come from the mock API.
  await expect(breadcrumb.getByText('Aldervane')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Wrenmoor Sofa' })).toBeVisible()
})

test('the header fits the dark mode switch and the credit top right without overlapping the breadcrumb', async ({ page }) => {
  await page.goto('/')
  const header = page.getByRole('banner')
  const credit = header.getByRole('link', { name: /by TinBui/ })
  await expect(credit).toBeVisible()
  await expect(header.getByText('Aldervane')).toBeVisible()

  const visible = await header
    .locator('nav li > span, button, a')
    .evaluateAll((els) =>
      els
        .map((el) => el.getBoundingClientRect())
        // The header row only: on desktop the Demo controls button floats bottom left.
        .filter((r) => r.width > 0 && r.top < 64)
        .map((r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })),
    )
  // Every crumb, the switch and the credit sit side by side on one row, left to right, none drawn over another.
  for (let i = 1; i < visible.length; i++) expect(visible[i].left).toBeGreaterThanOrEqual(visible[i - 1].right - 0.5)
  const creditBox = (await credit.boundingBox())!
  const viewport = page.viewportSize()!
  expect(viewport.width - (creditBox.x + creditBox.width)).toBeLessThan(viewport.width / 4)
})

test('dark mode survives a reload', async ({ page }) => {
  await page.goto('/')
  const toggle = page.getByRole('banner').getByRole('button', { name: 'Dark mode' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')

  await toggle.click()
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark')
  await page.reload()

  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
})
