import { expect, test } from '@playwright/test'

import { signIn, STAFF, waitForSync } from './helpers'

// SCN-2. Chromium's fake camera shows a test pattern, not a barcode, so this
// checks the camera starts, stops and loads the barcode reader from the app
// itself (offline-safe), not that a code is read; that is checked on a phone.
test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
})

test('the camera starts and stops, with the barcode reader served by the app', async ({ page }) => {
  const external: string[] = []
  page.on('request', (request) => {
    if (!request.url().startsWith('http://localhost') && !request.url().startsWith('http://127.0.0.1')) external.push(request.url())
  })
  await signIn(page, STAFF)
  await waitForSync(page)
  await page.getByRole('link', { name: 'Сканування' }).click()

  // In this desktop Chromium the native BarcodeDetector lacks our formats, so
  // the WebAssembly reader loads.
  const usesWasm = await page.evaluate(async () => {
    const native = (globalThis as { BarcodeDetector?: { getSupportedFormats: () => Promise<string[]> } }).BarcodeDetector
    if (!native) return true
    const formats = await native.getSupportedFormats()
    return !['ean_13', 'ean_8', 'upc_a', 'code_128'].every((format) => formats.includes(format))
  })
  const wasm = usesWasm ? page.waitForResponse((response) => response.url().endsWith('.wasm')) : null

  await page.getByRole('button', { name: 'Сканувати камерою' }).click()
  const video = page.getByLabel('Зображення з камери')
  await expect(video).toBeVisible()
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThanOrEqual(2)
  if (wasm) expect(new URL((await wasm).url()).origin).toBe(new URL(page.url()).origin)

  await page.getByRole('button', { name: 'Вимкнути камеру' }).click()
  await expect(video).toBeHidden()
  await expect(page.getByRole('button', { name: 'Сканувати камерою' })).toBeVisible()
  expect(external.filter((url) => url.includes('jsdelivr'))).toStrictEqual([])
})
