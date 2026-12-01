import { expect, test } from '@playwright/test'
import {
  clickDownload,
  demoControls,
  downloadedPercent,
  dropNetwork,
  fileRequests,
  readyExport,
  requestLog,
  restoreNetwork,
  setSpeed,
  setSwitch,
  startDownload,
  tray,
  zipEntries,
} from './helpers/demo'

const FRAMES = 144
const FIRST_FRAME = 'stone/wrenmoor-sofa_stone_frame-00.webp'

// Every test streams an 11.6 MB export through the in-page mock.
test.describe.configure({ timeout: 90_000 })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('downloads a real zip that unzips to 144 named frames', async ({ page }) => {
  await setSpeed(page, 'Download speed', 'Fast')
  await readyExport(page)
  const { saved } = await startDownload(page)

  const download = await saved
  expect(download.suggestedFilename()).toBe('wrenmoor-sofa_web-1600.zip')
  const entries = await zipEntries(download)
  expect(entries).toHaveLength(FRAMES)
  expect(entries).toContain(FIRST_FRAME)
  expect(entries).toContain('fjord/wrenmoor-sofa_fjord_frame-71.webp')
  await expect(page.getByRole('status')).toHaveText('Downloaded wrenmoor-sofa_web-1600.zip.')
})

test('shows percent, size and time left while downloading', async ({ page }) => {
  await setSpeed(page, 'Download speed', 'Slow')
  // About 160 s at this speed: long enough to read, and no zip to build before the first byte.
  await readyExport(page, 'Print — PNG originals (demo data)')
  await clickDownload(page)

  // The time left reads like formatDuration: `2 min 40 s`, `3 min` (a busy machine streams slower).
  await expect(tray(page).getByText(/^\d+% of 80\.6 MB, about (\d+ min( \d+ s)?|\d+ s) left$/)).toBeVisible({
    timeout: 30_000,
  })
  await expect(tray(page).getByText(/^\d+(\.\d)? [KM]B downloaded at \d+(\.\d)? [KM]?B\/s$/)).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Downloading.')
  await tray(page).getByRole('button', { name: 'Cancel' }).click()
})

test('resumes after a simulated outage from the same byte', async ({ page }) => {
  await setSpeed(page, 'Download speed', 'Slow')
  await readyExport(page, 'Web — WebP 800px')
  const { saved } = await startDownload(page)
  await expect.poll(() => downloadedPercent(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(5)

  await dropNetwork(page)
  await expect(
    tray(page).getByText(/^Connection lost at \d+%\. Will resume automatically when you're back online\.$/),
  ).toBeVisible()
  await expect(page.getByRole('status')).toHaveText(/^Connection lost at \d+%/)

  await setSpeed(page, 'Download speed', 'Fast')
  await restoreNetwork(page)
  const entries = await zipEntries(await saved)
  expect(entries).toHaveLength(FRAMES)
  expect(entries).toContain(FIRST_FRAME)

  const [first, resumed, ...rest] = await fileRequests(page)
  expect(rest).toEqual([])
  expect(first).toMatchObject({ status: '200', range: '' })
  expect(resumed.status).toBe('206')
  expect(resumed.range).toMatch(/^bytes=\d+-$/)
  expect(resumed.ifRange).toMatch(/^".+-v0"$/)
})

const RESTARTS = [
  { name: 'the server ignores Range', label: 'Server ignores Range', reason: "the server doesn't support resuming" },
  { name: 'the file changed', label: 'File changes mid-download', reason: 'the file changed on the server' },
] as const

for (const { name, label, reason } of RESTARTS) {
  test(`restarts with a reason when ${name}`, async ({ page }) => {
    await setSpeed(page, 'Download speed', 'Slow')
    await setSwitch(page, label, true)
    await readyExport(page, 'Web — WebP 800px')
    const { saved } = await startDownload(page)
    await expect.poll(() => downloadedPercent(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(3)

    await dropNetwork(page)
    await expect(tray(page).getByText(/^Connection lost at/)).toBeVisible()
    await restoreNetwork(page)
    await expect(tray(page).getByText(`Can't resume, restarting from the beginning: ${reason}`)).toBeVisible()
    await expect(page.getByRole('status')).toContainText(reason)

    await setSpeed(page, 'Download speed', 'Fast')
    expect(await zipEntries(await saved)).toHaveLength(FRAMES)
    const requests = await fileRequests(page)
    expect(requests).toHaveLength(3)
    expect(requests[1].status).toBe('200')
    expect(requests[1].range).toMatch(/^bytes=\d+-$/)
    expect(requests[2]).toMatchObject({ status: '200', range: '' })
  })
}

test('retries while online, then pauses and resumes on demand', async ({ page }) => {
  await setSpeed(page, 'Download speed', 'Slow')
  await readyExport(page, 'Web — WebP 800px')
  const { saved } = await startDownload(page)
  await expect.poll(() => downloadedPercent(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(3)

  // The server fails while the network stays up: automatic retries with backoff, then a pause.
  await setSwitch(page, 'File requests fail (server error)', true)
  await expect(tray(page).getByText('Retrying… (attempt 1 of 3)')).toBeVisible()
  await expect(tray(page).getByText('Retrying… (attempt 3 of 3)')).toBeVisible({ timeout: 10_000 })
  const paused = tray(page).getByText(/^Download paused at \d+%\.$/)
  await expect(paused).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('status')).toHaveText(/^Download paused at \d+%\.$/)

  await setSwitch(page, 'File requests fail (server error)', false)
  await setSpeed(page, 'Download speed', 'Fast')
  await tray(page).getByRole('button', { name: 'Resume download' }).click()
  const entries = await zipEntries(await saved)
  expect(entries).toHaveLength(FRAMES)
  expect(entries).toContain(FIRST_FRAME)

  const requests = await fileRequests(page)
  expect(requests.filter((row) => row.status === '503')).toHaveLength(3)
  const last = requests.at(-1)
  expect(last?.status).toBe('206')
  expect(last?.range).toMatch(/^bytes=\d+-$/)
})

test('cancel during download stops the transfer', async ({ page }) => {
  await setSpeed(page, 'Download speed', 'Slow')
  await readyExport(page, 'Web — WebP 800px')
  await clickDownload(page)
  await expect.poll(() => downloadedPercent(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(2)

  await tray(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('status')).toHaveText('Export cancelled.')
  const atCancel = await fileRequests(page)
  // Nothing to wait for: proving the transfer stays stopped needs a window (several chunks at this speed).
  await page.waitForTimeout(1000)
  expect(await fileRequests(page)).toEqual(atCancel)
  // The job is cancelled on the server too.
  expect((await requestLog(page)).some((row) => row.method === 'DELETE' && row.status === '204')).toBe(true)
})

test('reload during download restarts from zero', async ({ page }) => {
  await setSpeed(page, 'Download speed', 'Slow')
  await readyExport(page, 'Web — WebP 800px')
  await clickDownload(page)
  await expect.poll(() => downloadedPercent(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(3)

  await page.reload()
  await expect(
    tray(page).getByText("Download restarted from the beginning — partial data isn't kept after a reload."),
  ).toBeVisible({ timeout: 10_000 })
  await expect(page.getByRole('status')).toContainText('Download restarted from the beginning')
  // The log starts with the reload: the first file request asks for the whole file, no Range from old state.
  await expect.poll(async () => (await fileRequests(page)).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1)
  const [first] = await fileRequests(page)
  expect(first).toMatchObject({ status: '200', range: '', ifRange: '' })
  await tray(page).getByRole('button', { name: 'Cancel' }).click()
})

test('failed frames are retried and the viewer keeps working', async ({ page }) => {
  await setSwitch(page, 'Fail some frames', true)
  await page.reload()
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('data-drawn-src', /frame-00/)

  // Frame 9 (45°) failed once, was retried and is drawn.
  await viewer.focus()
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight')
  await expect(viewer).toHaveAttribute('aria-valuenow', '45')
  await expect(viewer).toHaveAttribute('data-drawn-src', /stone\/(800|1600)\/frame-09\.webp$/)

  await demoControls(page)
  const frame9 = (await requestLog(page)).filter((row) => row.url === 'stone/800/frame-09.webp')
  expect(frame9.map((row) => row.status)).toEqual(['500', '200'])
})
