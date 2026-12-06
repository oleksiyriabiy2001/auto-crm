import { expect, test } from '@playwright/test'

import { ADMIN, signIn } from './helpers'

// AUD-1: an admin sees who changed a product and how.
test('an edit shows in the product\'s audit history, before and after', async ({ page }) => {
  const name = `E2E журнал ${crypto.randomUUID().slice(0, 8)}`
  await signIn(page, ADMIN)

  await page.getByRole('link', { name: 'Додати товар' }).click()
  await page.getByLabel('Назва').fill(name)
  // A SKU lets a later export and re-import recognise the product.
  await page.getByLabel('Артикул').fill(`SKU-${crypto.randomUUID().slice(0, 8)}`)
  await page.getByLabel('Ціна продажу, грн').fill('100')
  await page.getByRole('button', { name: 'Створити' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()

  await page.getByRole('link', { name: 'Редагувати' }).click()
  await page.getByLabel('Ціна продажу, грн').fill('120')
  await page.getByRole('button', { name: 'Зберегти' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()

  await page.getByRole('link', { name: 'Журнал змін' }).filter({ visible: true }).last().click()
  await expect(page.getByText(`Лише товар: ${name}`)).toBeVisible()
  // The entry comes from the server, after the edit syncs.
  const entry = page.getByRole('listitem').filter({ hasText: 'Зміна товару' })
  await expect(entry).toHaveCount(1, { timeout: 15_000 })
  await expect(entry).toContainText('Андрій Адмін')
  // The arrow between the values is an icon; screen readers hear "було … стало".
  await expect(entry.getByRole('definition')).toHaveText(/було\s*100,00.*стало\s*120,00/)

  await page.getByLabel('Дія').selectOption({ label: 'Видалення товару' })
  await expect(page.getByText('Нічого не знайдено')).toBeVisible()
  await page.getByLabel('Дія').selectOption({ label: 'Усі дії' })

  await page.getByRole('button', { name: 'Показати всі товари' }).click()
  await expect(page).toHaveURL(/\/audit$/)
  await expect(page.getByText(`Лише товар: ${name}`)).toBeHidden()
})
