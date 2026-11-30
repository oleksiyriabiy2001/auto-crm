import { expect, test } from '@playwright/test'

import { PRODUCT, scan, signIn, STAFF, waitForServiceWorker, waitForSync } from './helpers'

// Seeded barcodes (supabase/seed.sql).
const PRODUCT_BARCODE = '4011558000000'
const ANTIFREEZE = 'Антифриз G12+, 1 л'
const ANTIFREEZE_BARCODE = '4820000000024'

test.beforeEach(async ({ page }) => {
  await signIn(page, STAFF)
  await waitForSync(page)
})

test('a scan anywhere opens the product, offline too', async ({ page, context }) => {
  await waitForServiceWorker(page)
  await context.setOffline(true)
  await scan(page, PRODUCT_BARCODE)
  await expect(page.getByRole('heading', { name: PRODUCT })).toBeVisible()
  await expect(page.getByText(`Знайдено: ${PRODUCT}`)).toBeVisible()
})

test('an unknown barcode offers to create a product with it, prefilled', async ({ page }) => {
  const code = `E2E-${String(Date.now())}`
  await scan(page, code)
  const panel = page.getByRole('dialog', { name: /Невідомий штрихкод/ })
  await expect(panel).toBeVisible()
  await panel.getByRole('button', { name: 'Створити товар із цим штрихкодом' }).click()
  await expect(page.getByRole('heading', { name: 'Новий товар' })).toBeVisible()
  await expect(page.getByLabel('Штрихкод')).toHaveValue(code)
})

test('an unknown barcode can be attached to an existing product, as the shop\'s own label', async ({ page }) => {
  const code = `SHOP-E2E-${String(Date.now())}`
  await scan(page, code)
  const panel = page.getByRole('dialog', { name: /Невідомий штрихкод/ })
  await panel.getByPlaceholder('Назва або артикул').fill('W 712')
  await panel.getByRole('listitem').filter({ hasText: PRODUCT }).getByRole('button', { name: 'Додати' }).click()
  await expect(page.getByRole('heading', { name: PRODUCT, level: 1 })).toBeVisible()
  await expect(page.getByText(code)).toBeVisible()

  // The label now finds the product, like its own barcode.
  await page.getByRole('link', { name: 'Товари' }).click()
  await scan(page, code)
  await expect(page.getByRole('heading', { name: PRODUCT, level: 1 })).toBeVisible()
})

test('closing the panel returns focus to where it was', async ({ page }) => {
  const link = page.getByRole('link', { name: PRODUCT, exact: true }).filter({ visible: true })
  await link.focus()
  await scan(page, `NOPE-${String(Date.now())}`)
  const panel = page.getByRole('dialog', { name: /Невідомий штрихкод/ })
  await expect(panel.getByRole('heading')).toBeFocused()
  await panel.getByRole('button', { name: 'Закрити' }).click()
  await expect(panel).toBeHidden()
  await expect(link).toBeFocused()
})

test('typing in a field stays typing: a scan into the search box searches', async ({ page }) => {
  const search = page.getByPlaceholder('Пошук за назвою, артикулом або штрихкодом')
  await search.click()
  await scan(page, PRODUCT_BARCODE)
  await expect(search).toHaveValue(PRODUCT_BARCODE)
  await expect(page.getByRole('heading', { name: 'Товари' })).toBeVisible()
  await expect(page.getByRole('link', { name: PRODUCT, exact: true }).filter({ visible: true })).toBeVisible()
})

test.describe('scan screen', () => {
  test.beforeEach(async ({ page }) => {
    await page.getByRole('link', { name: 'Сканування' }).click()
    await expect(page.getByRole('heading', { name: 'Сканування' })).toBeVisible()
  })

  test('lookup mode shows the scanned product without leaving the screen', async ({ page }) => {
    await scan(page, PRODUCT_BARCODE)
    await expect(page.getByRole('heading', { name: PRODUCT, level: 2 })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Сканування' })).toBeVisible()
  })

  test('receive mode: scans build a list that survives a reload and is recorded together offline', async ({ page, context }) => {
    await waitForServiceWorker(page)
    await page.getByRole('button', { name: 'Надходження' }).click()
    await scan(page, PRODUCT_BARCODE)
    await scan(page, ANTIFREEZE_BARCODE)
    await scan(page, PRODUCT_BARCODE)
    await expect(page.getByLabel(`Кількість: ${PRODUCT}`)).toHaveValue('2')
    await expect(page.getByLabel(`Кількість: ${ANTIFREEZE}`)).toHaveValue('1')

    await page.reload()
    await expect(page.getByLabel(`Кількість: ${PRODUCT}`)).toHaveValue('2')

    await context.setOffline(true)
    await page.getByRole('button', { name: 'Записати надходження (2)' }).click()
    await expect(page.getByText('Записано рухів: 2')).toBeVisible()
    await expect(page.getByText('Не синхронізовано: 2')).toBeVisible()
    await expect(page.getByLabel(`Кількість: ${PRODUCT}`)).toBeHidden()

    await context.setOffline(false)
    await waitForSync(page)
    await expect(page.getByText('Не синхронізовано: 2')).toBeHidden()
  })
})
