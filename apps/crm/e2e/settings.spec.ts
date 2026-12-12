import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

import { ADMIN, signIn, STAFF, waitForServiceWorker, waitForSync } from './helpers'

// SET-1. The tests share the seeded shop with every other spec, so each one
// puts the settings back as the seed left them before it ends.
const SEEDED_NAME = 'Автосервіс Демо'

const unique = () => crypto.randomUUID().slice(0, 8)

const openSettings = async (page: Page): Promise<void> => {
  await page.getByRole('link', { name: 'Налаштування' }).click()
  await expect(page.getByRole('heading', { name: 'Налаштування' })).toBeVisible()
  await expect(page.getByLabel('Назва магазину')).not.toHaveValue('')
}

const save = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Зберегти' }).click()
  await expect(page.getByText('Налаштування збережено')).toBeVisible()
}

// The badge next to the heading shows from the save (the sync waits 500 ms
// after a write) until the server has the edit and it is pulled back.
const unsyncedBadge = (page: Page) => page.getByRole('main').getByText('Не синхронізовано', { exact: true })

const saveAndSync = async (page: Page): Promise<void> => {
  await save(page)
  await expect(unsyncedBadge(page)).toBeVisible()
  await expect(unsyncedBadge(page)).toBeHidden({ timeout: 15_000 })
}

// The seeded settings: only the name, no default threshold.
const restoreSettings = async (page: Page): Promise<void> => {
  await page.goto('/settings')
  await expect(page.getByLabel('Назва магазину')).not.toHaveValue('')
  await page.getByLabel('Назва магазину').fill(SEEDED_NAME)
  for (const label of ['Юридична назва', 'ІПН або ЄДРПОУ', 'IBAN', 'Адреса', 'Телефон', 'Електронна пошта', 'Мінімальний залишок за замовчуванням']) {
    await page.getByLabel(label, { exact: true }).fill('')
  }
  await saveAndSync(page)
}

const sidebar = (page: Page) => page.locator('#app-sidebar')

test('settings edited offline sync, and show in the sidebar, on the printed report, in the audit log and to staff', async ({ browser }) => {
  const name = `Автозапчастини ${unique()}`
  const adminContext = await browser.newContext()
  const admin = await adminContext.newPage()
  await signIn(admin, ADMIN)
  await waitForSync(admin)
  await waitForServiceWorker(admin)
  await openSettings(admin)

  // Offline: saved on the device, shown at once and marked unsynced.
  await adminContext.setOffline(true)
  await admin.getByLabel('Назва магазину').fill(name)
  await admin.getByLabel('Юридична назва').fill('ФОП Іваненко Іван Іванович')
  await admin.getByLabel('ІПН або ЄДРПОУ').fill('1234 5678')
  await admin.getByLabel('IBAN').fill('ua21 3223 1300 0002 6007 2335 6600 1')
  await admin.getByLabel('Адреса').fill('м. Київ, вул. Лесі Українки, 1')
  await admin.getByLabel('Телефон').fill('+380 44 000 00 00')
  await save(admin)
  // As stored: spaces gone, upper case.
  await expect(admin.getByLabel('IBAN')).toHaveValue('UA213223130000026007233566001')
  await expect(admin.getByLabel('ІПН або ЄДРПОУ')).toHaveValue('12345678')
  await expect(unsyncedBadge(admin)).toBeVisible()
  await expect(sidebar(admin).getByText(name)).toBeVisible()

  // Back online, the edit syncs.
  await adminContext.setOffline(false)
  await expect(unsyncedBadge(admin)).toBeHidden({ timeout: 15_000 })

  // On paper, the daily report's header carries the details.
  await admin.goto('/reports/daily')
  await expect(admin.getByRole('heading', { name: /Звіт за день/, level: 1 })).toBeVisible()
  await admin.emulateMedia({ media: 'print' })
  await expect(admin.getByRole('main').getByText(name)).toBeVisible()
  await expect(admin.getByText('ФОП Іваненко Іван Іванович · ЄДРПОУ 12345678 · м. Київ, вул. Лесі Українки, 1 · +380 44 000 00 00')).toBeVisible()
  await admin.emulateMedia({ media: 'screen' })

  // The audit log has the edit, linked to the settings.
  await admin.goto('/audit')
  const entry = admin.getByRole('listitem').filter({ hasText: name })
  await expect(entry.getByText('Зміна налаштувань')).toBeVisible()
  await expect(entry.getByRole('link', { name: 'Налаштування магазину' })).toBeVisible()

  // Staff see the new name but cannot open the settings.
  const staffContext = await browser.newContext()
  const staff = await staffContext.newPage()
  await signIn(staff, STAFF)
  await waitForSync(staff)
  await expect(sidebar(staff).getByText(name)).toBeVisible()
  await expect(staff.getByRole('link', { name: 'Налаштування' })).toHaveCount(0)
  await staff.goto('/settings')
  await expect(staff.getByRole('heading', { name: 'Товари' })).toBeVisible()

  await restoreSettings(admin)
  await expect(sidebar(admin).getByText(SEEDED_NAME)).toBeVisible()
  await staffContext.close()
  await adminContext.close()
})

test('the shop\'s default threshold flags products without their own; a product\'s own wins', async ({ page }) => {
  const withoutOwn = `E2E без мінімуму ${unique()}`
  const withOwn = `E2E з мінімумом ${unique()}`
  await signIn(page, ADMIN)
  await waitForSync(page)

  // Two products with 2 in stock: one with no threshold, one with its own 1.
  for (const [name, minStock] of [[withoutOwn, ''], [withOwn, '1']] as const) {
    await page.goto('/products/new')
    await page.getByLabel('Назва').fill(name)
    await page.getByLabel('Артикул').fill(`SKU-${unique()}`)
    await page.getByLabel('Мінімальний залишок').fill(minStock)
    await page.getByRole('button', { name: 'Створити' }).click()
    await expect(page.getByRole('heading', { name })).toBeVisible()
    await page.getByLabel('Тип').selectOption({ label: 'Надходження' })
    await page.getByLabel('Кількість').fill('2')
    await page.getByRole('button', { name: 'Записати', exact: true }).click()
    await expect(page.getByText('Записано: Надходження')).toBeVisible()
  }
  await expect(page.getByText('Низький залишок')).toBeHidden()

  await openSettings(page)
  await page.getByLabel('Мінімальний залишок за замовчуванням').fill('3')
  await saveAndSync(page)

  // The product without a threshold now counts as low; the other keeps its 1.
  await page.goto('/products')
  await page.getByLabel('Лише з низьким залишком').check()
  await expect(page.getByRole('row').filter({ hasText: withoutOwn })).toHaveCount(1)
  await expect(page.getByRole('row').filter({ hasText: withOwn })).toHaveCount(0)
  await page.getByRole('link', { name: withoutOwn, exact: true }).filter({ visible: true }).click()
  await expect(page.getByText('Низький залишок')).toBeVisible()
  await expect(page.getByText('3 шт (за замовчуванням)')).toBeVisible()

  await restoreSettings(page)
})

test('an invalid IBAN is explained next to the field and nothing is saved', async ({ page }) => {
  await signIn(page, ADMIN)
  await waitForSync(page)
  await openSettings(page)

  await page.getByLabel('IBAN').fill('UA21 3223 1300 0002 6007 2335 6600 2')
  await page.getByRole('button', { name: 'Зберегти' }).click()
  await expect(page.getByText('Перевірте IBAN: UA і 27 цифр')).toBeVisible()
  await expect(page.getByLabel(/IBAN/)).toBeFocused()
  await expect(page.getByText('Налаштування збережено')).toBeHidden()
  await expect(page.getByText('Не синхронізовано: 1')).toBeHidden()
})
