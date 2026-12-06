import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'

import { ADMIN, openProduct, PRODUCT, recordSale, signIn, waitForServiceWorker, waitForSync } from './helpers'

test('a sale recorded offline shows in today\'s daily report, and the day can be changed', async ({ page, context }) => {
  await signIn(page, ADMIN)
  await waitForSync(page)
  await waitForServiceWorker(page)
  await context.setOffline(true)

  await openProduct(page, PRODUCT)
  await recordSale(page)

  await page.getByRole('link', { name: 'Звіти' }).click()
  await page.getByRole('link', { name: 'Звіт за день' }).click()
  await expect(page.getByRole('heading', { name: /Звіт за день/, level: 1 })).toBeVisible()
  const sales = page.getByRole('region', { name: /Продажі/ })
  await expect(sales.getByRole('link', { name: PRODUCT })).toBeVisible()
  await expect(page.getByText('Виручка', { exact: true })).toBeVisible()

  // Nothing after today; the previous day, then back.
  await expect(page.getByRole('button', { name: 'Наступний день' })).toBeDisabled()
  await page.getByRole('button', { name: 'Попередній день' }).click()
  await expect(page.getByRole('button', { name: 'Наступний день' })).toBeEnabled()
  await page.getByRole('button', { name: 'Сьогодні' }).click()
  await expect(sales.getByRole('link', { name: PRODUCT })).toBeVisible()

  await context.setOffline(false)
  await waitForSync(page)
})

test('the daily report prints without the app around it, with the shop and print time', async ({ page }) => {
  await signIn(page, ADMIN)
  await waitForSync(page)
  await page.goto('/reports/daily')
  await expect(page.getByRole('heading', { name: /Звіт за день/, level: 1 })).toBeVisible()

  // The button opens the browser's Print (stubbed: a real dialog blocks the test).
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printed = 'yes'
    }
  })
  await page.getByRole('button', { name: 'Друкувати' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes')

  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('navigation')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Друкувати' })).toBeHidden()
  await expect(page.getByLabel('День', { exact: true })).toBeHidden()
  await expect(page.getByRole('main').getByText('Автосервіс Демо')).toBeVisible()
  await expect(page.getByText(/Категорія: Усі категорії · Надруковано/)).toBeVisible()
  await page.pdf({ path: 'test-results/daily-report.pdf', format: 'A4' })
})

test('the daily report downloads as CSV that Excel in Ukrainian opens', async ({ page }) => {
  await signIn(page, ADMIN)
  await waitForSync(page)
  await openProduct(page, PRODUCT)
  await recordSale(page)
  await waitForSync(page)

  await page.goto('/reports/daily')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Завантажити CSV' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^auto-crm-daily-\d{4}-\d{2}-\d{2}\.csv$/)
  const text = (await readFile(await file.path())).toString('utf-8')
  expect(text.startsWith('﻿Дата;Тип;Артикул;Товар;')).toBe(true)
  expect(text).toContain(`;Продаж;`)
  expect(text).toContain(PRODUCT)
})

test('a category with no sales says so, and the day\'s change is announced', async ({ page }) => {
  await signIn(page, ADMIN)
  await waitForSync(page)
  await page.goto('/reports/daily')
  await page.getByLabel('День', { exact: true }).fill('2025-01-15')
  await expect(page.getByText('Звіт за 15.01.2025. Продажі: 0 поз., виручка 0,00 грн.')).toBeAttached()
  await expect(page.getByText('Цього дня продажів не було.')).toBeVisible()
  await page.getByLabel('Категорія').selectOption({ label: 'Фільтри' })
  await expect(page.getByText('Цього дня в категорії «Фільтри» продажів не було.')).toBeVisible()
})
