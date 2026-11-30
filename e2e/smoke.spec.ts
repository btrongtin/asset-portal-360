import { expect, test } from '@playwright/test'

test('renders the portal shell', async ({ page }) => {
  await page.goto('/')
  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(breadcrumb.getByText('Lumenfold Portal')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Wrenmoor Sofa' })).toBeVisible()
})
