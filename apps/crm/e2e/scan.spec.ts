import { expect, test } from '@playwright/test'

import { PRODUCT, scan, signIn, STAFF, waitForServiceWorker, waitForSync } from './helpers'

// Seeded barcode of PRODUCT (supabase/seed.sql).
const PRODUCT_BARCODE = '4011558000000'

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

test('typing in a field stays typing: a scan into the search box searches', async ({ page }) => {
  const search = page.getByPlaceholder('Пошук за назвою, артикулом або штрихкодом')
  await search.click()
  await scan(page, PRODUCT_BARCODE)
  await expect(search).toHaveValue(PRODUCT_BARCODE)
  await expect(page.getByRole('heading', { name: 'Товари' })).toBeVisible()
  await expect(page.getByRole('link', { name: PRODUCT, exact: true }).filter({ visible: true })).toBeVisible()
})
