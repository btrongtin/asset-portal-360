import { expect, type Page, test } from '@playwright/test'

const ESTIMATE = /^144 images, about \d+(\.\d)? MB$/

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

async function openExportDialog(page: Page) {
  await page.getByRole('button', { name: 'Export images' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export images' })
  await expect(dialog).toBeVisible()
  return dialog
}

async function storedJobCount(page: Page): Promise<number> {
  return page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('mock:jobs') ?? '{}') as object).length)
}

test('shows an estimate from the API', async ({ page }) => {
  const dialog = await openExportDialog(page)
  await expect(dialog.getByText(ESTIMATE)).toBeVisible()
})

test('the estimate follows the chosen colours and format', async ({ page }) => {
  const dialog = await openExportDialog(page)
  const estimate = dialog.getByText(ESTIMATE)
  await expect(estimate).toBeVisible()

  await dialog.getByRole('checkbox', { name: 'Fjord' }).click()
  await expect(dialog.getByText(/^72 images, about \d+(\.\d)? MB$/)).toBeVisible()

  await dialog.getByRole('radio', { name: 'Print — PNG originals (demo data)' }).click()
  await expect(dialog.getByText('72 images, about 40.3 MB')).toBeVisible()
})

test('double-clicking Export creates a single job', async ({ page }) => {
  const dialog = await openExportDialog(page)
  await expect(dialog.getByText(ESTIMATE)).toBeVisible()

  await dialog.getByRole('button', { name: 'Export', exact: true }).dblclick()

  await expect(dialog).toBeHidden()
  expect(await storedJobCount(page)).toBe(1)
  const active = await page.evaluate(() => JSON.parse(localStorage.getItem('portal:active-export') ?? 'null') as unknown)
  expect(active).toMatchObject({
    request: { productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'], preset: 'web-1600' },
    downloading: false,
  })
})

test('Export is disabled with no variant selected', async ({ page }) => {
  const dialog = await openExportDialog(page)
  await dialog.getByRole('checkbox', { name: 'Stone' }).click()
  await dialog.getByRole('checkbox', { name: 'Fjord' }).click()

  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeDisabled()
  await expect(dialog.getByText('Choose at least one colour.')).toBeVisible()
})

test('Cancel closes without creating a job', async ({ page }) => {
  const dialog = await openExportDialog(page)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  expect(await storedJobCount(page)).toBe(0)
})

test('uses a centred dialog on desktop', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chrome', 'desktop layout')
  const dialog = await openExportDialog(page)
  const box = await dialog.boundingBox()
  const viewport = page.viewportSize()
  if (!box || !viewport) throw new Error('no layout')
  expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(4)
})

test('uses a drawer on mobile', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'iphone-webkit', 'phone layout')
  const dialog = await openExportDialog(page)
  // Wait for the slide-up to settle before measuring.
  await expect(async () => {
    const box = await dialog.boundingBox()
    const viewport = page.viewportSize()
    if (!box || !viewport) throw new Error('no layout')
    expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThan(2)
    expect(box.width).toBeCloseTo(viewport.width, 0)
  }).toPass()
})
