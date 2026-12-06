import { expect, test } from '@playwright/test'

import { ADMIN, movementRow, openProduct, PRODUCT, recordSale, signIn, STAFF, waitForServiceWorker, waitForSync } from './helpers'

// The phase 2 gate (SPEC.md roadmap): the app works offline and syncs without
// losing data.
test('work recorded offline survives a reload and reaches another user once back online', async ({ browser }) => {
  const staffContext = await browser.newContext()
  const staff = await staffContext.newPage()
  await signIn(staff, STAFF)
  await waitForSync(staff)
  await waitForServiceWorker(staff)
  await openProduct(staff, PRODUCT)

  // Offline: the sale is saved on the device and marked unsynced.
  await staffContext.setOffline(true)
  // The sync status screen readers announce, next to the visible one.
  await expect(staff.getByRole('status').filter({ hasText: 'Немає зв’язку' })).toHaveCount(1)
  const note = await recordSale(staff)
  await expect(staff.getByText('Не синхронізовано: 1')).toBeVisible()
  await expect(movementRow(staff, note).getByText('Не синхронізовано')).toBeVisible()

  // Still offline, the app reloads from the service worker, stays signed in
  // and still has the sale.
  await staff.reload()
  await expect(staff.getByRole('heading', { name: PRODUCT })).toBeVisible()
  await expect(movementRow(staff, note).getByText('Не синхронізовано')).toBeVisible()

  // Back online, the sale syncs.
  await staffContext.setOffline(false)
  await waitForSync(staff)
  await expect(staff.getByText('Не синхронізовано: 1')).toBeHidden()
  await expect(movementRow(staff, note)).toBeVisible()
  await expect(movementRow(staff, note).getByText('Не синхронізовано')).toBeHidden()

  // Another user on another device receives it.
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signIn(admin, ADMIN)
  await waitForSync(admin)
  await openProduct(admin, PRODUCT)
  await expect(movementRow(admin, note)).toBeVisible()

  await staffContext.close()
  await adminContext.close()
})

test('signing out with unsynced changes asks first', async ({ page, context }) => {
  await signIn(page, STAFF)
  await waitForSync(page)
  await openProduct(page, PRODUCT)
  await context.setOffline(true)
  await recordSale(page)

  await page.getByRole('button', { name: 'Вийти' }).click()
  const asked = page.getByRole('dialog')
  await expect(asked).toContainText('Несинхронізованих змін: 1')
  await asked.getByRole('button', { name: 'Скасувати' }).click()
  await expect(asked).toBeHidden()
  await expect(page.getByRole('button', { name: 'Вийти' })).toBeVisible()

  // Let the sale sync, so the next run starts clean.
  await context.setOffline(false)
  await waitForSync(page)
})

test('an offline start with no saved session opens sign-in', async ({ page, context }) => {
  await page.goto('/login')
  await waitForServiceWorker(page)
  await context.setOffline(true)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible()
})
