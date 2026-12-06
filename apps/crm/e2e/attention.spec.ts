import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

import { ADMIN, openProduct, signIn, STAFF, waitForSync } from './helpers'

const addBarcode = async (page: Page, product: string, barcode: string): Promise<void> => {
  await page.getByRole('navigation').getByRole('link', { name: 'Товари' }).click()
  await openProduct(page, product)
  await page.getByPlaceholder('Штрихкод').fill(barcode)
  await page.getByRole('button', { name: 'Додати', exact: true }).click()
  await expect(page.getByText(barcode)).toBeVisible()
}

// SYN-2: two devices, offline, give the same new barcode to different
// products. The second to sync is refused, and its user decides about it.
test('a change the server refuses waits in "needs attention" until discarded', async ({ browser }) => {
  const barcode = `E2E-${crypto.randomUUID().slice(0, 8)}`
  const adminContext = await browser.newContext()
  const staffContext = await browser.newContext()
  const admin = await adminContext.newPage()
  const staff = await staffContext.newPage()
  await signIn(admin, ADMIN)
  await signIn(staff, STAFF)
  await waitForSync(admin)
  await waitForSync(staff)

  await adminContext.setOffline(true)
  await staffContext.setOffline(true)
  await addBarcode(admin, 'Фільтр повітряний C 30 005', barcode)
  await addBarcode(staff, 'Колодки гальмівні передні', barcode)

  await adminContext.setOffline(false)
  await expect(admin.getByText(/Не синхронізовано/)).toHaveCount(0, { timeout: 15_000 })
  await staffContext.setOffline(false)

  const attention = staff.getByRole('navigation').getByRole('link', { name: /Потребує уваги/ })
  await expect(attention).toHaveText(/1/, { timeout: 15_000 })
  await attention.click()
  const item = staff.getByRole('listitem').filter({ hasText: barcode })
  await expect(item).toContainText('Додавання штрихкоду')
  await expect(item).toContainText('Цей штрихкод уже має інший товар.')

  await item.getByRole('button', { name: 'Відкинути' }).click()
  await staff.getByRole('dialog').getByRole('button', { name: 'Відкинути' }).click()
  await expect(staff.getByText('Усе гаразд: немає змін, які сервер відхилив.')).toBeVisible()
  await expect(attention).toHaveText('Потребує уваги')

  // Leave the seeded product as it was.
  await admin.getByRole('listitem').filter({ hasText: barcode }).getByRole('button', { name: 'Видалити' }).click()
  await expect(admin.getByText(barcode)).toBeHidden()
  await expect(admin.getByText(/Не синхронізовано/)).toHaveCount(0, { timeout: 15_000 })

  await adminContext.close()
  await staffContext.close()
})
