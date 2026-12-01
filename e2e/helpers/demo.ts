import { type Download, expect, type Locator, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { readFile } from 'node:fs/promises'

/** Opens the Demo controls panel (if closed) and returns it. */
export async function demoControls(page: Page): Promise<Locator> {
  const trigger = page.getByRole('button', { name: 'Demo controls' })
  if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click()
  const panel = page.getByRole('region', { name: /^Demo controls/ })
  await expect(panel).toBeVisible()
  return panel
}

export async function setSpeed(
  page: Page,
  group: 'Download speed' | 'Packaging speed',
  speed: 'Slow' | 'Normal' | 'Fast',
): Promise<void> {
  const panel = await demoControls(page)
  await panel.getByRole('radiogroup', { name: group }).getByRole('radio', { name: speed }).click()
}

export async function setSwitch(page: Page, label: string, on: boolean): Promise<void> {
  const box = (await demoControls(page)).getByRole('checkbox', { name: label })
  if ((await box.getAttribute('aria-checked')) !== String(on)) await box.click()
}

export async function dropNetwork(page: Page): Promise<void> {
  await (await demoControls(page)).getByRole('button', { name: 'Drop network now' }).click()
}

export async function restoreNetwork(page: Page): Promise<void> {
  await (await demoControls(page)).getByRole('button', { name: 'Restore network' }).click()
}

export interface LogRow {
  method: string
  url: string
  status: string
  range: string
  ifRange: string
  bytes: string
}

/** The request log of this page load, oldest first. */
export async function requestLog(page: Page): Promise<LogRow[]> {
  const table = (await demoControls(page)).getByRole('table', { name: 'Request log' })
  const rows = await table
    .locator('tbody tr')
    .evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? '')))
  return rows.reverse().map(([method, url, status, range, ifRange, bytes]) => ({ method, url, status, range, ifRange, bytes }))
}

export async function fileRequests(page: Page): Promise<LogRow[]> {
  return (await requestLog(page)).filter((row) => row.url.endsWith('/file'))
}

export const tray = (page: Page): Locator => page.getByRole('region', { name: 'Export progress' })

export type ExportPreset = 'Web — WebP 1600px' | 'Web — WebP 800px' | 'Print — PNG originals (demo data)'

/**
 * Exports both colours and waits until the export can be downloaded. The web presets are a real
 * zip that the mock builds from the frames before the first byte (slow when many tests run at
 * once); 800px (about 1.5 MB) keeps the tests that cut a download short light enough to run in
 * parallel. Print is seeded demo data: no build, the first byte comes at once.
 */
export async function readyExport(page: Page, preset: ExportPreset = 'Web — WebP 1600px'): Promise<void> {
  await setSpeed(page, 'Packaging speed', 'Fast')
  await page.getByRole('button', { name: 'Export images' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export images' })
  await dialog.getByRole('radio', { name: preset }).click()
  await dialog.getByRole('button', { name: 'Export', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(tray(page).getByRole('button', { name: /^Download \(/ })).toBeVisible({ timeout: 15_000 })
}

/** Starts the download without waiting for the saved file (for tests that cancel or reload). */
export async function clickDownload(page: Page): Promise<void> {
  await tray(page).getByRole('button', { name: /^Download \(/ }).click()
}

/**
 * Starts the download. `saved` settles with the file the browser saves; it is wrapped in an
 * object because an async function returning a promise would wait for the whole download.
 */
export async function startDownload(page: Page): Promise<{ saved: Promise<Download> }> {
  const saved = page.waitForEvent('download', { timeout: 90_000 })
  await clickDownload(page)
  return { saved }
}

/** The names inside the saved zip (it must unzip). */
export async function zipEntries(download: Download): Promise<string[]> {
  return Object.keys(unzipSync(new Uint8Array(await readFile(await download.path()))))
}

/** The percent the tray shows while bytes arrive. */
export async function downloadedPercent(page: Page): Promise<number> {
  const text = (await tray(page).getByText(/^\d+% of /).textContent({ timeout: 1000 }).catch(() => null)) ?? ''
  return Number(/^(\d+)%/.exec(text)?.[1] ?? -1)
}
