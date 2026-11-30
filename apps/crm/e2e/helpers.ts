import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

// Seeded users (supabase/seed.sql).
export const STAFF = 'staff@example.com'
export const ADMIN = 'admin@example.com'
const PASSWORD = 'password123'

// A seeded product in the demo shop.
export const PRODUCT = 'Фільтр масляний W 712/95'

export const signIn = async (page: Page, email: string): Promise<void> => {
  await page.goto('/login')
  await page.getByLabel('Електронна пошта').fill(email)
  await page.getByLabel('Пароль').fill(PASSWORD)
  await page.getByRole('button', { name: 'Увійти' }).click()
  await expect(page.getByRole('heading', { name: 'Товари' })).toBeVisible()
}

// The first sync has finished.
export const waitForSync = async (page: Page): Promise<void> => {
  await expect(page.getByText('Синхронізовано', { exact: true })).toBeVisible({ timeout: 15_000 })
}

// The page is controlled by the service worker, so it loads offline. The
// worker activates only after precaching the app shell.
export const waitForServiceWorker = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
}

export const openProduct = async (page: Page, name: string): Promise<void> => {
  await page.getByRole('link', { name, exact: true }).filter({ visible: true }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
}

// Records a sale of one unit with a note no other run has used, so the test
// can find exactly this movement on another device.
export const recordSale = async (page: Page): Promise<string> => {
  const note = `e2e ${crypto.randomUUID()}`
  await page.getByLabel('Тип').selectOption({ label: 'Продаж' })
  await page.getByLabel('Кількість').fill('1')
  await page.getByLabel('Примітка').fill(note)
  await page.getByRole('button', { name: 'Записати', exact: true }).click()
  await expect(page.getByText('Записано: Продаж')).toBeVisible()
  return note
}

export const movementRow = (page: Page, note: string) => page.getByRole('row').filter({ hasText: note })

// A USB scanner: the code as fast keys, then Enter (SCN-1).
export const scan = async (page: Page, code: string): Promise<void> => {
  await page.keyboard.type(code, { delay: 5 })
  await page.keyboard.press('Enter')
}
