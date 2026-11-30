import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'

import { ADMIN, PRODUCT, signIn, waitForServiceWorker, waitForSync } from './helpers'

test.beforeEach(async ({ page }) => {
  await signIn(page, ADMIN)
  await waitForSync(page)
  await page.getByRole('link', { name: 'Імпорт і експорт' }).click()
  await expect(page.getByRole('heading', { name: 'Імпорт і експорт', level: 1 })).toBeVisible()
})

test('the export opens in Excel as is, and importing it back changes nothing', async ({ page }) => {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Завантажити CSV' }).click()
  const path = await (await download).path()
  const csv = await readFile(path, 'utf8')
  expect(csv.startsWith('﻿Назва;Артикул;Штрихкоди')).toBe(true)
  expect(csv).toContain(PRODUCT)

  await page.getByLabel('Файл CSV').setInputFiles(path)
  await page.getByRole('button', { name: 'Переглянути зміни' }).click()
  await expect(page.getByRole('button', { name: 'Імпортувати (0)' })).toBeDisabled()
})

test('a new product imported offline appears with its opening stock and syncs', async ({ page, context }) => {
  await waitForServiceWorker(page)
  await context.setOffline(true)
  const sku = `E2E-${String(Date.now())}`
  const name = `Імпортований товар ${sku}`
  await page.getByLabel('Файл CSV').setInputFiles({
    name: 'products.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`Назва;Артикул;Ціна;Кількість\n${name};${sku};12,50;3\n`, 'utf8'),
  })
  await expect(page.getByText(/рядків 1, кодування UTF-8/)).toBeVisible()
  await page.getByRole('button', { name: 'Переглянути зміни' }).click()
  await expect(page.getByRole('cell', { name })).toBeVisible()
  await page.getByRole('button', { name: 'Імпортувати (1)' }).click()
  await expect(page.getByText('Імпорт завершено. Записано рядків: 1.', { exact: false })).toBeVisible()

  await page.getByRole('link', { name: 'Товари' }).click()
  await page.getByPlaceholder('Пошук за назвою, артикулом або штрихкодом').fill(sku)
  await page.getByRole('link', { name, exact: true }).filter({ visible: true }).click()
  await expect(page.getByText('3 шт').first()).toBeVisible()

  await context.setOffline(false)
  await waitForSync(page)
})
