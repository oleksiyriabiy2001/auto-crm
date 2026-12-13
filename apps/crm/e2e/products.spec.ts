import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

import { ADMIN, PRODUCT, signIn, STAFF, waitForSync } from './helpers'

const unique = () => crypto.randomUUID().slice(0, 8)

const recordMovement = async (page: Page, type: string, quantity: string, note = ''): Promise<void> => {
  await page.getByLabel('Тип').selectOption({ label: type })
  await page.getByLabel('Кількість').fill(quantity)
  await page.getByLabel('Примітка').fill(note)
  await page.getByRole('button', { name: 'Записати', exact: true }).click()
  await expect(page.getByText(`Записано: ${type}`)).toBeVisible()
}

// The big stock figure on the product page.
const stock = (page: Page) => page.getByText('Залишок', { exact: true }).locator('xpath=following-sibling::p[1]')

test('an admin creates, edits, stocks, sells, deletes and restores a product', async ({ page }) => {
  const name = `E2E товар ${unique()}`
  const renamed = `${name} (змінено)`
  const barcode = `E2E-${unique()}`
  await signIn(page, ADMIN)

  // Create, with a barcode.
  await page.getByRole('link', { name: 'Додати товар' }).click()
  await page.getByLabel('Назва').fill(name)
  await page.getByLabel('Артикул').fill(`SKU-${unique()}`)
  await page.getByLabel('Ціна продажу, грн').fill('250,50')
  await page.getByLabel('Мінімальний залишок').fill('2')
  await page.getByLabel('Штрихкод').fill(barcode)
  await page.getByRole('button', { name: 'Створити' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
  await expect(stock(page)).toHaveText('0 шт')
  await expect(page.getByText('Низький залишок')).toBeVisible()
  await expect(page.getByText(barcode)).toBeVisible()

  // Stock in, then a sale.
  await recordMovement(page, 'Надходження', '5')
  await expect(stock(page)).toHaveText('5 шт')
  await recordMovement(page, 'Продаж', '2', `e2e ${unique()}`)
  await expect(stock(page)).toHaveText('3 шт')
  await expect(page.getByRole('row').filter({ hasText: 'Продаж' })).toHaveCount(1)

  // Edit.
  await page.getByRole('link', { name: 'Редагувати' }).click()
  await expect(page.getByLabel('Назва')).toHaveValue(name)
  await page.getByLabel('Назва').fill(renamed)
  await page.getByLabel('Ціна продажу, грн').fill('300')
  await page.getByRole('button', { name: 'Зберегти' }).click()
  await expect(page.getByRole('heading', { name: renamed })).toBeVisible()
  await expect(page.getByText(/300,00/)).toBeVisible()

  // Barcodes are managed on the product page.
  const extra = `E2E-${unique()}`
  await page.getByPlaceholder('Штрихкод').fill(extra)
  await page.getByRole('button', { name: 'Додати', exact: true }).click()
  await expect(page.getByText(extra)).toBeVisible()
  await page.getByRole('listitem').filter({ hasText: extra }).getByRole('button', { name: 'Видалити' }).click()
  await expect(page.getByRole('status').filter({ hasText: `Штрихкод ${extra} видалено` })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: extra })).toHaveCount(0)

  // Delete asks first, in the app's dialog. Esc cancels and gives focus back.
  const deleteButton = page.getByRole('button', { name: 'Видалити', exact: true }).first()
  const confirmDialog = page.getByRole('dialog')
  await deleteButton.click()
  await expect(confirmDialog).toContainText('Видалити товар?')
  await expect(confirmDialog.getByRole('button', { name: 'Скасувати' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(confirmDialog).toBeHidden()
  await expect(deleteButton).toBeFocused()
  await expect(page.getByText('Видалено', { exact: true })).toHaveCount(0)

  // Confirmed, it deletes; then restore from the list.
  await deleteButton.click()
  await confirmDialog.getByRole('button', { name: 'Видалити' }).click()
  await expect(confirmDialog).toBeHidden()
  await expect(page.getByText('Видалено', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'До списку товарів' }).click()
  await page.getByPlaceholder('Назва, артикул або штрихкод').fill(renamed)
  await expect(page.getByText('Нічого не знайдено')).toBeVisible()
  await page.getByRole('button', { name: 'Видалені' }).click()
  await page.getByRole('row').filter({ hasText: renamed }).getByRole('button', { name: 'Відновити' }).click()
  await expect(page.getByRole('status').filter({ hasText: `Товар «${renamed}» відновлено` })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: renamed })).toHaveCount(0)
  await page.getByRole('button', { name: 'Активні' }).click()
  await expect(page.getByRole('row').filter({ hasText: renamed })).toHaveCount(1)
  // Nothing left unsynced for the next test.
  await expect(page.getByText(/Не синхронізовано/)).toHaveCount(0, { timeout: 15_000 })
  await waitForSync(page)
})

test('the list searches by barcode, filters low stock and sorts by a column', async ({ page }) => {
  await signIn(page, ADMIN)
  const search = page.getByPlaceholder('Назва, артикул або штрихкод')
  await search.fill('W 712/95')
  await expect(page.getByRole('row').filter({ hasText: PRODUCT })).toHaveCount(1)
  await search.fill('')

  // Sorted by name to start with; a click reverses it, another click on a
  // new column sorts by that.
  const nameHeader = page.getByRole('columnheader', { name: /Назва/ })
  const priceHeader = page.getByRole('columnheader', { name: /Ціна/ })
  await expect(nameHeader).toHaveAttribute('aria-sort', 'ascending')
  await nameHeader.getByRole('button').click()
  await expect(nameHeader).toHaveAttribute('aria-sort', 'descending')
  await priceHeader.getByRole('button').click()
  await expect(priceHeader).toHaveAttribute('aria-sort', 'ascending')
  await expect(nameHeader).not.toHaveAttribute('aria-sort')

  await page.getByLabel('Лише з низьким залишком').check()
  await expect(page.getByRole('row').filter({ hasText: PRODUCT })).toHaveCount(0)
})

test('a form explains what is missing and focuses it', async ({ page }) => {
  await signIn(page, ADMIN)
  await page.getByRole('link', { name: 'Додати товар' }).click()
  await page.getByLabel('Ціна продажу, грн').fill('abc')
  await page.getByRole('button', { name: 'Створити' }).click()
  await expect(page.getByText('Вкажіть назву')).toBeVisible()
  await expect(page.getByText('Вкажіть суму, наприклад 250,50')).toBeVisible()
  await expect(page.getByLabel('Назва')).toBeFocused()

  // An adjustment needs a note.
  await page.goto('/products')
  await page.getByRole('link', { name: PRODUCT, exact: true }).filter({ visible: true }).click()
  await page.getByLabel('Тип').selectOption({ label: 'Коригування' })
  await expect(page.getByLabel('Кількість')).toHaveAttribute('placeholder', '+2 або -1')
  await page.getByLabel('Кількість').fill('-1')
  await page.getByRole('button', { name: 'Записати', exact: true }).click()
  await expect(page.getByText('Для коригування потрібна примітка')).toBeVisible()
  await expect(page.getByLabel('Примітка')).toBeFocused()
})

test('staff see no cost, no admin actions and only their movement types', async ({ page }) => {
  await signIn(page, STAFF)
  await page.getByRole('link', { name: PRODUCT, exact: true }).filter({ visible: true }).click()
  await expect(page.getByRole('heading', { name: PRODUCT })).toBeVisible()
  await expect(page.getByText('Собівартість')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Редагувати' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Видалити', exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Тип').locator('option')).toHaveText(['Надходження', 'Продаж', 'Використання', 'Повернення'])
})

test('a return without shifts brings the goods back to stock', async ({ page }) => {
  const name = `E2E повернення ${unique()}`
  await signIn(page, STAFF)
  await page.getByRole('link', { name: 'Додати товар' }).click()
  await page.getByLabel('Назва').fill(name)
  await page.getByLabel('Артикул').fill(`SKU-${unique()}`)
  await page.getByRole('button', { name: 'Створити' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()

  await recordMovement(page, 'Надходження', '2')
  await recordMovement(page, 'Повернення', '1')
  await expect(stock(page)).toHaveText('3 шт')
  await expect(page.getByRole('row').filter({ hasText: 'Повернення' })).toContainText('+1')
  await waitForSync(page)
})
