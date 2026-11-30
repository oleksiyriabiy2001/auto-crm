import { expect, test } from '@playwright/test'

import { ADMIN, signIn, waitForServiceWorker, waitForSync } from './helpers'

// Seeded: the brake pads are sold out (supabase/seed.sql), and no e2e test
// touches them.
const SOLD_OUT = 'Колодки гальмівні передні'

test('reports open offline, computed on the device', async ({ page, context }) => {
  await signIn(page, ADMIN)
  await waitForSync(page)
  await waitForServiceWorker(page)
  await context.setOffline(true)

  await page.getByRole('link', { name: 'Звіти' }).click()
  await expect(page.getByRole('heading', { name: 'Звіти', level: 1 })).toBeVisible()
  await expect(page.getByText('Вартість за собівартістю')).toBeVisible()
  const low = page.getByRole('region', { name: /Мало або немає на складі/ })
  await expect(low.getByRole('link', { name: SOLD_OUT })).toBeVisible()

  await expect(page.getByText('Надходження і витрата')).toBeVisible()
  await page.getByText('Показати таблицею').click()
  await expect(page.getByRole('columnheader', { name: 'Період' })).toBeVisible()

  await page.screenshot({ path: 'test-results/reports.png', fullPage: true })
})

test('a date range that ends before it starts is explained, not drawn', async ({ page }) => {
  await signIn(page, ADMIN)
  await waitForSync(page)
  await page.getByRole('link', { name: 'Звіти' }).click()
  await page.getByLabel('З', { exact: true }).fill('2026-12-31')
  await page.getByLabel('По', { exact: true }).fill('2026-01-01')
  await expect(page.getByText('Дата «з» має бути не пізніше за дату «по».')).toBeVisible()
  await expect(page.getByText('Надходження і витрата')).toBeHidden()
})
